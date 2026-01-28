{{
  config(
    materialized='table',
    tags=['silver', 'revenue_governance', 'policy_calc']
  )
}}

{#
  Silver Fact Table: Order Revenue by Policy

  Purpose: Pre-calculate revenue for each order × policy combination
  Grain: One row per order per policy

  This model enables:
  - Fast aggregation for official/ops revenue reports
  - Bridge analysis between different policy definitions
  - Policy version tracking for audit trail
#}

WITH orders AS (
    SELECT * FROM {{ ref('silver_fact_orders') }}
),

policies AS (
    SELECT * FROM {{ ref('silver_revenue_policies') }}
    WHERE is_active = TRUE
),

cross_calc AS (
    SELECT
        -- Order keys
        o.order_key,
        o.shopify_order_id,
        o.order_name,

        -- Policy keys
        p.policy_id,
        p.policy_name,
        p.policy_type,
        p.policy_version_label,

        -- Date basis (order_date or ship_date)
        CASE
            WHEN p.date_basis = 'order_date' THEN o.order_date_jst
            -- ship_date: use fulfillment date if available, fallback to order_date
            ELSE COALESCE(NULL, o.order_date_jst)  -- TODO: Add fulfillment_date when available
        END AS revenue_date,

        -- Original amounts for bridge analysis
        o.product_sales_tax_incl,
        o.product_sales_tax_excl,
        o.shipping_revenue,
        o.discount_amount,
        o.refund_product,
        o.refund_shipping,
        o.tax_amount,

        -- Calculated revenue by policy
        {{ calculate_revenue_by_policy(
            'o.product_sales_tax_incl',
            'o.product_sales_tax_excl',
            'o.shipping_revenue',
            'o.discount_amount',
            'o.refund_product',
            'o.refund_shipping',
            'p.tax_handling',
            'p.shipping_handling',
            'p.discount_handling',
            'p.refund_handling'
        ) }} AS calculated_revenue,

        -- Inclusion flag (cancel handling)
        CASE
            WHEN p.cancel_handling = 'exclude' AND o.is_cancelled THEN FALSE
            ELSE TRUE
        END AS is_included,

        -- Order status for filtering
        o.is_cancelled,
        o.is_confirmed,

        -- Metadata
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM orders o
    CROSS JOIN policies p
)

SELECT * FROM cross_calc
