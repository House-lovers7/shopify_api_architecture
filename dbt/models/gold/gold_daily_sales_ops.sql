{{
  config(
    materialized='table',
    tags=['gold', 'revenue_governance', 'ops'],
    unique_key=['report_date', 'policy_id']
  )
}}

{#
  Gold Report: Ops Daily Sales (Multi-Policy)

  Purpose: 施策効果判定用売上レポート
  Grain: One row per day per ops policy (JST)
  Policy: Revenue_ops_* (multiple definitions allowed)

  Rules:
  - 複数定義OK
  - policy@version 必須表示
  - 公式との差分はBridgeで説明可能

  Usage:
  - 施策効果分析
  - A/Bテスト評価
  - マーケティングROI計算
#}

WITH revenue_calc AS (
    SELECT * FROM {{ ref('silver_order_revenue_calc') }}
    WHERE policy_type = 'ops'
      AND is_included = TRUE
),

daily_aggregated AS (
    SELECT
        revenue_date AS report_date,
        policy_id,
        policy_name,
        policy_version_label,

        -- Order counts
        COUNT(*) AS order_count,
        SUM(CASE WHEN is_confirmed THEN 1 ELSE 0 END) AS confirmed_order_count,
        SUM(CASE WHEN is_cancelled THEN 1 ELSE 0 END) AS cancelled_order_count,

        -- Ops revenue
        SUM(calculated_revenue) AS revenue_ops,

        -- Component breakdown
        SUM(product_sales_tax_incl) AS total_product_sales_tax_incl,
        SUM(product_sales_tax_excl) AS total_product_sales_tax_excl,
        SUM(shipping_revenue) AS total_shipping,
        SUM(discount_amount) AS total_discount,
        SUM(refund_product) AS total_refund

    FROM revenue_calc
    GROUP BY revenue_date, policy_id, policy_name, policy_version_label
),

final AS (
    SELECT
        report_date,
        policy_id,

        -- Policy version (必須表示 for Tableau/資料)
        policy_version_label AS policy_version,

        -- Ops revenue
        revenue_ops,

        -- Supporting metrics
        order_count,
        confirmed_order_count,
        cancelled_order_count,
        ROUND(revenue_ops / NULLIF(order_count, 0), 0) AS avg_order_value,

        -- Component breakdown (for analysis)
        total_product_sales_tax_incl,
        total_product_sales_tax_excl,
        total_shipping,
        total_discount,
        total_refund,

        -- Metadata
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM daily_aggregated
)

SELECT * FROM final
ORDER BY report_date DESC, policy_id
