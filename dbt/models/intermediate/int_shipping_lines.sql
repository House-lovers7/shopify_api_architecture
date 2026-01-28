{{
  config(
    materialized='view',
    tags=['intermediate', 'shipping', 'sr03']
  )
}}

{#
  Intermediate model: Shipping Lines
  Flattens shippingLines array from orders

  Source: stg_shopify_orders
  Grain: One row per shipping line

  SR03: Shipping fee tracking
#}

WITH orders_with_shipping AS (
    SELECT
        shopify_order_id,
        shopify_order_gid,
        order_name,
        current_shipping_price,
        shipping_lines_raw,
        _loaded_at
    FROM {{ ref('stg_shopify_orders') }}
    WHERE shipping_lines_raw IS NOT NULL
),

flattened_shipping AS (
    SELECT
        o.shopify_order_id,
        o.shopify_order_gid,
        o.order_name,
        o.current_shipping_price AS order_current_shipping_price,

        -- Shipping line details
        sl.value:node:title::STRING AS shipping_title,

        -- Original price (before discounts)
        TRY_CAST(sl.value:node:originalPriceSet:shopMoney:amount::STRING AS DECIMAL(18,2)) AS original_price,

        -- Discounted price (after discounts)
        TRY_CAST(sl.value:node:discountedPriceSet:shopMoney:amount::STRING AS DECIMAL(18,2)) AS discounted_price,

        -- Tax lines (nested)
        sl.value:node:taxLines AS tax_lines_raw,

        -- Calculate discount on shipping
        TRY_CAST(sl.value:node:originalPriceSet:shopMoney:amount::STRING AS DECIMAL(18,2))
        - TRY_CAST(sl.value:node:discountedPriceSet:shopMoney:amount::STRING AS DECIMAL(18,2)) AS shipping_discount,

        -- Sequence
        sl.index AS shipping_line_sequence,

        o._loaded_at

    FROM orders_with_shipping o,
    LATERAL FLATTEN(input => o.shipping_lines_raw:edges) sl
),

-- Calculate tax per shipping line
shipping_with_tax AS (
    SELECT
        fs.*,

        -- Sum tax amounts from tax_lines
        (
            SELECT COALESCE(SUM(TRY_CAST(t.value:priceSet:shopMoney:amount::STRING AS DECIMAL(18,2))), 0)
            FROM LATERAL FLATTEN(input => fs.tax_lines_raw, outer => true) t
        ) AS shipping_tax_amount,

        -- Get tax rate (assume single rate per line)
        (
            SELECT MAX(TRY_CAST(t.value:rate::STRING AS DECIMAL(10,4)))
            FROM LATERAL FLATTEN(input => fs.tax_lines_raw, outer => true) t
        ) AS shipping_tax_rate

    FROM flattened_shipping fs
)

SELECT
    -- Keys
    shopify_order_id,
    shopify_order_gid,
    order_name,

    -- Shipping line details
    shipping_title,
    shipping_line_sequence,

    -- Amounts
    original_price,
    discounted_price,
    shipping_discount,
    shipping_tax_amount,
    shipping_tax_rate,

    -- Calculated totals
    discounted_price + COALESCE(shipping_tax_amount, 0) AS shipping_total_with_tax,

    -- Order-level reference
    order_current_shipping_price,

    -- Flags
    shipping_discount > 0 AS has_shipping_discount,

    -- Raw data
    tax_lines_raw,

    -- Metadata
    _loaded_at

FROM shipping_with_tax
