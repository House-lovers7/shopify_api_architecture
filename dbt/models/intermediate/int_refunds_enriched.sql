{{
  config(
    materialized='view',
    tags=['intermediate', 'refunds', 'sr05']
  )
}}

{#
  Intermediate model: Refunds Enriched
  Flattens refunds array from orders

  Source: stg_shopify_orders
  Grain: One row per refund

  SR05: Refund tracking
#}

WITH orders_with_refunds AS (
    SELECT
        shopify_order_id,
        shopify_order_gid,
        order_name,
        refunds_raw,
        _loaded_at
    FROM {{ ref('stg_shopify_orders') }}
    WHERE refunds_raw IS NOT NULL
      AND ARRAY_SIZE(refunds_raw) > 0
),

flattened_refunds AS (
    SELECT
        o.shopify_order_id,
        o.shopify_order_gid,
        o.order_name,

        -- Refund ID
        r.value:id::STRING AS refund_gid,
        REGEXP_REPLACE(r.value:id::STRING, '^gid://shopify/Refund/', '') AS refund_id,

        -- Refund details
        TRY_TO_TIMESTAMP_NTZ(r.value:createdAt::STRING) AS refund_created_at,
        r.value:note::STRING AS refund_note,

        -- Total refunded amount
        TRY_CAST(r.value:totalRefundedSet:shopMoney:amount::STRING AS DECIMAL(18,2)) AS total_refunded_amount,
        r.value:totalRefundedSet:shopMoney:currencyCode::STRING AS currency_code,

        -- Nested arrays for further processing
        r.value:refundLineItems AS refund_line_items_raw,
        r.value:refundShippingLines AS refund_shipping_lines_raw,

        -- Calculate product refund (sum of refundLineItems)
        (
            SELECT COALESCE(SUM(TRY_CAST(rli.value:node:subtotalSet:shopMoney:amount::STRING AS DECIMAL(18,2))), 0)
            FROM LATERAL FLATTEN(input => r.value:refundLineItems:edges, outer => true) rli
        ) AS refund_product_amount,

        -- Calculate shipping refund (sum of refundShippingLines)
        (
            SELECT COALESCE(SUM(TRY_CAST(rsl.value:node:subtotalAmountSet:shopMoney:amount::STRING AS DECIMAL(18,2))), 0)
            FROM LATERAL FLATTEN(input => r.value:refundShippingLines:edges, outer => true) rsl
        ) AS refund_shipping_amount,

        -- Count of line items refunded
        (
            SELECT COUNT(*)
            FROM LATERAL FLATTEN(input => r.value:refundLineItems:edges, outer => true) rli
            WHERE rli.value IS NOT NULL
        ) AS refund_line_item_count,

        -- Refund index within order
        r.index AS refund_sequence,

        o._loaded_at

    FROM orders_with_refunds o,
    LATERAL FLATTEN(input => o.refunds_raw) r
)

SELECT
    -- Keys
    shopify_order_id,
    shopify_order_gid,
    order_name,
    refund_gid,
    refund_id,

    -- Refund details
    refund_created_at,
    refund_note,
    refund_sequence,

    -- Amounts
    total_refunded_amount,
    refund_product_amount,
    refund_shipping_amount,
    currency_code,

    -- Validation: total should equal product + shipping
    total_refunded_amount - (refund_product_amount + refund_shipping_amount) AS amount_discrepancy,

    -- Counts
    refund_line_item_count,

    -- Raw data for debugging
    refund_line_items_raw,
    refund_shipping_lines_raw,

    -- Metadata
    _loaded_at

FROM flattened_refunds
