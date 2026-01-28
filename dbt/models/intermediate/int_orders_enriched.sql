{{
  config(
    materialized='view',
    tags=['intermediate', 'orders']
  )
}}

{#
  Intermediate model: Orders with business rules applied

  Business Rules Applied:
  - SR01: Net sales calculation
  - SR04: Cancellation flag
  - SR07: Confirmation status
  - Date dimensions for reporting
#}

WITH orders AS (
    SELECT * FROM {{ ref('stg_shopify_orders') }}
),

enriched AS (
    SELECT
        -- Keys
        shopify_order_id,
        shopify_order_gid,
        order_name,

        -- Timestamps
        created_at_utc,
        created_at_jst,
        updated_at_utc,
        cancelled_at_utc,

        -- Date dimensions (JST)
        DATE(created_at_jst) AS order_date_jst,
        DATE_TRUNC('month', created_at_jst)::DATE AS order_month_jst,
        DATE_TRUNC('week', created_at_jst)::DATE AS order_week_jst,
        EXTRACT(HOUR FROM created_at_jst) AS order_hour_jst,
        DAYOFWEEK(created_at_jst) AS order_day_of_week,

        -- Status
        display_financial_status,
        display_fulfillment_status,
        cancel_reason,

        -- SR04: Cancellation flag
        CASE WHEN cancelled_at_utc IS NOT NULL THEN TRUE ELSE FALSE END AS is_cancelled,

        -- SR01: Sales amounts
        total_price AS gross_sales_amount,
        current_total_price,
        current_subtotal_price,
        current_total_discounts AS discount_amount,
        current_total_tax AS tax_amount,
        current_shipping_price AS shipping_amount,

        -- SR01: Net sales calculation
        {{ calculate_net_sales('current_total_price', 'current_shipping_price', false) }} AS net_product_sales,
        {{ calculate_net_sales('current_total_price', 'current_shipping_price', true) }} AS net_total_sales,

        -- SR07: Confirmation status
        {{ determine_confirmation(
            'display_financial_status',
            'display_fulfillment_status',
            'cancelled_at_utc',
            'created_at_utc'
        ) }} AS is_confirmed,

        -- Discounts
        discount_code,
        discount_codes_array,
        ARRAY_SIZE(discount_codes_array) AS discount_code_count,

        -- Customer
        customer_gid,
        customer_email,
        email_marketing_state,
        customer_tags_array,

        -- SR09: Marketing exclusion flag
        CASE
            WHEN email_marketing_state != 'SUBSCRIBED' THEN TRUE
            WHEN ARRAY_CONTAINS('DO_NOT_CONTACT'::VARIANT, customer_tags_array) THEN TRUE
            ELSE FALSE
        END AS is_marketing_excluded,

        -- Raw arrays for downstream models
        line_items_raw,
        refunds_raw,
        transactions_raw,
        discount_applications_raw,
        shipping_lines_raw,

        -- Metadata
        _loaded_at,
        _source

    FROM orders
)

SELECT * FROM enriched
