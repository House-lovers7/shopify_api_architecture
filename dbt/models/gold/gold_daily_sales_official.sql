{{
  config(
    materialized='table',
    tags=['gold', 'revenue_governance', 'official'],
    unique_key='report_date'
  )
}}

{#
  Gold Report: Official Daily Sales

  Purpose: 公式売上レポート（評価・経営報告用）
  Grain: One row per day (JST)
  Policy: Revenue_official_v1

  Rules:
  - 期中変更禁止
  - キャンセル除外、税込、送料除外、割引控除、返品除外
  - policy@version 必須表示

  Usage:
  - 経営会議資料
  - 評価指標
  - 外部報告
#}

WITH revenue_calc AS (
    SELECT * FROM {{ ref('silver_order_revenue_calc') }}
    WHERE policy_id = 'official_v1'
      AND is_included = TRUE
),

daily_aggregated AS (
    SELECT
        revenue_date AS report_date,
        policy_version_label,

        -- Order counts
        COUNT(*) AS order_count,
        SUM(CASE WHEN is_confirmed THEN 1 ELSE 0 END) AS confirmed_order_count,

        -- Official revenue
        SUM(calculated_revenue) AS revenue_official,

        -- Component breakdown (for audit)
        SUM(product_sales_tax_incl) AS total_product_sales_tax_incl,
        SUM(discount_amount) AS total_discount,
        SUM(refund_product) AS total_refund

    FROM revenue_calc
    GROUP BY revenue_date, policy_version_label
),

final AS (
    SELECT
        report_date,

        -- Policy version (必須表示 for Tableau/資料)
        policy_version_label AS policy_version,

        -- Official revenue KPI
        revenue_official AS revenue_official_v1,

        -- Supporting metrics
        order_count,
        confirmed_order_count,
        ROUND(revenue_official / NULLIF(order_count, 0), 0) AS avg_order_value,

        -- Audit trail
        total_product_sales_tax_incl,
        total_discount,
        total_refund,

        -- Metadata
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM daily_aggregated
)

SELECT * FROM final
ORDER BY report_date DESC
