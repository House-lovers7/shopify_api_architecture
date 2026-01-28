{{
  config(
    materialized='table',
    tags=['gold', 'g01', 'daily_sales'],
    unique_key='report_date'
  )
}}

{#
  G01: Daily Sales Report

  Purpose: Marketing team daily sales dashboard
  Grain: One row per day (JST)
  Update Frequency: Daily

  Metrics:
  - Order count (total, confirmed, cancelled)
  - GMV (Gross Merchandise Value)
  - Net sales (confirmed orders only)
  - Discount usage
#}

WITH orders AS (
    SELECT * FROM {{ ref('silver_fact_orders') }}
),

daily_aggregated AS (
    SELECT
        order_date_jst AS report_date,

        -- Order counts
        COUNT(*) AS total_order_count,
        SUM(CASE WHEN is_confirmed THEN 1 ELSE 0 END) AS confirmed_order_count,
        SUM(CASE WHEN is_cancelled THEN 1 ELSE 0 END) AS cancelled_order_count,
        SUM(CASE WHEN NOT is_confirmed AND NOT is_cancelled THEN 1 ELSE 0 END) AS pending_order_count,

        -- GMV (all orders)
        SUM(gross_sales_amount) AS gmv,

        -- Net sales (confirmed orders only)
        SUM(CASE WHEN is_confirmed THEN net_product_sales ELSE 0 END) AS confirmed_net_product_sales,
        SUM(CASE WHEN is_confirmed THEN net_total_sales ELSE 0 END) AS confirmed_net_total_sales,

        -- Discounts
        SUM(discount_amount) AS total_discount_amount,
        SUM(CASE WHEN discount_code IS NOT NULL THEN 1 ELSE 0 END) AS orders_with_discount_count,

        -- Refunds
        SUM(refunded_amount) AS total_refunded_amount,

        -- Shipping
        SUM(shipping_amount) AS total_shipping_revenue,

        -- Tax
        SUM(tax_amount) AS total_tax_collected,

        -- Average order value
        AVG(gross_sales_amount) AS avg_order_value,
        AVG(CASE WHEN is_confirmed THEN net_product_sales END) AS avg_confirmed_order_value,

        -- Customer metrics
        COUNT(DISTINCT customer_gid) AS unique_customer_count

    FROM orders
    GROUP BY order_date_jst
),

final AS (
    SELECT
        report_date,

        -- Order counts
        total_order_count,
        confirmed_order_count,
        cancelled_order_count,
        pending_order_count,

        -- Sales metrics
        gmv,
        confirmed_net_product_sales,
        confirmed_net_total_sales,

        -- Discount metrics
        total_discount_amount,
        orders_with_discount_count,
        ROUND(orders_with_discount_count * 100.0 / NULLIF(total_order_count, 0), 2) AS discount_usage_rate,

        -- Refund metrics
        total_refunded_amount,
        ROUND(total_refunded_amount * 100.0 / NULLIF(gmv, 0), 2) AS refund_rate,

        -- Shipping & Tax
        total_shipping_revenue,
        total_tax_collected,

        -- Averages
        ROUND(avg_order_value, 0) AS avg_order_value,
        ROUND(avg_confirmed_order_value, 0) AS avg_confirmed_order_value,

        -- Customer
        unique_customer_count,

        -- Metadata
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM daily_aggregated
)

SELECT * FROM final
ORDER BY report_date DESC
