{{
  config(
    materialized='view',
    tags=['intermediate', 'discounts', 'sr02']
  )
}}

{#
  Intermediate model: Discount Applications
  Flattens discountApplications array from orders

  Source: stg_shopify_orders
  Grain: One row per discount application

  SR02: Coupon/Discount tracking
#}

WITH orders_with_discounts AS (
    SELECT
        shopify_order_id,
        shopify_order_gid,
        order_name,
        discount_code,
        discount_codes_array,
        discount_applications_raw,
        current_total_discounts,
        _loaded_at
    FROM {{ ref('stg_shopify_orders') }}
    WHERE discount_applications_raw IS NOT NULL
      AND ARRAY_SIZE(discount_applications_raw:edges) > 0
),

flattened_discounts AS (
    SELECT
        o.shopify_order_id,
        o.shopify_order_gid,
        o.order_name,
        o.discount_code AS order_discount_code,
        o.current_total_discounts AS order_total_discounts,

        -- Discount application details
        d.value:node:allocationMethod::STRING AS allocation_method,
        d.value:node:targetSelection::STRING AS target_selection,
        d.value:node:targetType::STRING AS target_type,

        -- Value (can be MoneyV2 or PricingPercentageValue)
        d.value:node:value:amount::STRING AS discount_amount,
        d.value:node:value:currencyCode::STRING AS currency_code,
        d.value:node:value:percentage::NUMBER AS discount_percentage,

        -- Type-specific fields
        d.value:node:code::STRING AS discount_code,
        d.value:node:title::STRING AS discount_title,

        -- Determine discount type
        CASE
            WHEN d.value:node:code IS NOT NULL THEN 'code'
            WHEN d.value:node:title IS NOT NULL AND d.value:node:code IS NULL THEN
                CASE
                    WHEN d.value:node:__typename = 'AutomaticDiscountApplication' THEN 'automatic'
                    ELSE 'manual'
                END
            ELSE 'unknown'
        END AS discount_type,

        -- Sequence
        d.index AS discount_sequence,

        o._loaded_at

    FROM orders_with_discounts o,
    LATERAL FLATTEN(input => o.discount_applications_raw:edges) d
)

SELECT
    -- Keys
    shopify_order_id,
    shopify_order_gid,
    order_name,

    -- Discount details
    COALESCE(discount_code, discount_title) AS discount_identifier,
    discount_code,
    discount_title,
    discount_type,
    discount_sequence,

    -- Allocation
    allocation_method,
    target_selection,
    target_type,

    -- Value
    TRY_CAST(discount_amount AS DECIMAL(18,2)) AS discount_amount,
    discount_percentage,
    currency_code,

    -- Derived: Is percentage-based or fixed amount
    discount_percentage IS NOT NULL AS is_percentage_discount,
    discount_amount IS NOT NULL AS is_fixed_amount_discount,

    -- Target type flags
    target_type = 'LINE_ITEM' AS targets_line_items,
    target_type = 'SHIPPING_LINE' AS targets_shipping,

    -- Order-level reference
    order_discount_code,
    order_total_discounts,

    -- Metadata
    _loaded_at

FROM flattened_discounts
