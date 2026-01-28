{{
  config(
    materialized='table',
    tags=['gold', 'revenue_governance', 'bridge'],
    unique_key=['report_date', 'ops_policy_id']
  )
}}

{#
  Gold Report: Revenue Bridge (Official vs Ops)

  Purpose: 公式売上とOps売上の差分を要素別に説明
  Grain: One row per day per ops policy (JST)

  This is the "揉めを終わらせる武器":
  - 数字が違う理由を即座に説明可能
  - unexplained_diff が0に近ければ、差分は全て説明済み

  Diff Components:
  - diff_cancelled: キャンセル除外/含むの差
  - diff_tax: 税込/税抜の差
  - diff_shipping: 送料込/除外の差
  - diff_discount: 割引控除/別管理の差
  - diff_refund: 返品除外/含むの差
#}

WITH official AS (
    SELECT
        revenue_date,
        order_key,
        calculated_revenue AS official_revenue,
        product_sales_tax_incl AS official_product_tax_incl,
        product_sales_tax_excl AS official_product_tax_excl,
        shipping_revenue AS official_shipping,
        discount_amount AS official_discount,
        refund_product AS official_refund,
        is_included AS official_included
    FROM {{ ref('silver_order_revenue_calc') }}
    WHERE policy_id = 'official_v1'
),

ops AS (
    SELECT
        revenue_date,
        order_key,
        policy_id AS ops_policy_id,
        policy_version_label AS ops_policy_version,
        calculated_revenue AS ops_revenue,
        product_sales_tax_incl AS ops_product_tax_incl,
        product_sales_tax_excl AS ops_product_tax_excl,
        shipping_revenue AS ops_shipping,
        discount_amount AS ops_discount,
        refund_product AS ops_refund,
        is_included AS ops_included,
        is_cancelled
    FROM {{ ref('silver_order_revenue_calc') }}
    WHERE policy_type = 'ops'
),

order_level_bridge AS (
    SELECT
        COALESCE(o.revenue_date, p.revenue_date) AS revenue_date,
        o.order_key,
        p.ops_policy_id,
        p.ops_policy_version,

        -- Revenue values
        CASE WHEN o.official_included THEN o.official_revenue ELSE 0 END AS official_revenue,
        CASE WHEN p.ops_included THEN p.ops_revenue ELSE 0 END AS ops_revenue,

        -- Diff: Cancelled orders (included in ops but excluded in official)
        CASE
            WHEN p.is_cancelled AND p.ops_included AND NOT o.official_included
            THEN p.ops_revenue
            ELSE 0
        END AS diff_cancelled,

        -- Diff: Tax handling (tax_incl vs tax_excl)
        -- Official uses tax_incl, ops might use tax_excl
        CASE
            WHEN p.ops_included AND o.official_included
            THEN p.ops_product_tax_excl - o.official_product_tax_incl
            ELSE 0
        END AS diff_tax_base,

        -- Diff: Shipping (official excludes, ops might include)
        CASE
            WHEN p.ops_included
            THEN COALESCE(p.ops_shipping, 0)
            ELSE 0
        END AS diff_shipping_base,

        -- Diff: Discount handling (deduct vs separate)
        CASE
            WHEN p.ops_included
            THEN COALESCE(p.ops_discount, 0)
            ELSE 0
        END AS diff_discount_base,

        -- Diff: Refund handling (official excludes)
        CASE
            WHEN p.ops_included AND o.official_included
            THEN COALESCE(o.official_refund, 0)
            ELSE 0
        END AS diff_refund_base

    FROM official o
    FULL OUTER JOIN ops p
        ON o.order_key = p.order_key
        AND o.revenue_date = p.revenue_date
),

daily_bridge AS (
    SELECT
        revenue_date AS report_date,
        ops_policy_id,
        ops_policy_version,

        -- Aggregated revenues
        SUM(official_revenue) AS official_revenue,
        SUM(ops_revenue) AS ops_revenue,
        SUM(ops_revenue) - SUM(official_revenue) AS total_diff,

        -- Diff components
        SUM(diff_cancelled) AS diff_cancelled,
        SUM(diff_tax_base) AS diff_tax,
        SUM(diff_shipping_base) AS diff_shipping,
        SUM(diff_discount_base) AS diff_discount,
        SUM(diff_refund_base) AS diff_refund

    FROM order_level_bridge
    GROUP BY revenue_date, ops_policy_id, ops_policy_version
),

final AS (
    SELECT
        report_date,
        ops_policy_id,
        ops_policy_version,

        -- Revenue comparison
        official_revenue,
        ops_revenue,
        total_diff,

        -- Diff breakdown
        diff_cancelled,
        diff_tax,
        diff_shipping,
        diff_discount,
        diff_refund,

        -- Validation: unexplained diff should be close to 0
        ABS(
            total_diff
            - (diff_cancelled + diff_tax + diff_shipping + diff_discount + diff_refund)
        ) AS unexplained_diff,

        -- Diff as percentage
        ROUND(total_diff * 100.0 / NULLIF(official_revenue, 0), 2) AS diff_percentage,

        -- Metadata
        'Revenue_official_v1@v1' AS official_policy_version,
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM daily_bridge
)

SELECT * FROM final
ORDER BY report_date DESC, ops_policy_id
