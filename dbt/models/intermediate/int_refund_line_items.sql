{{
  config(
    materialized='view',
    tags=['intermediate', 'refunds', 'sr05']
  )
}}

{#
  Intermediate model: Refund Line Items
  Flattens refundLineItems from each refund

  Source: int_refunds_enriched
  Grain: One row per refund line item

  SR05: Refund line-level tracking
#}

WITH refunds AS (
    SELECT
        shopify_order_id,
        shopify_order_gid,
        order_name,
        refund_gid,
        refund_id,
        refund_created_at,
        refund_line_items_raw,
        _loaded_at
    FROM {{ ref('int_refunds_enriched') }}
    WHERE refund_line_items_raw IS NOT NULL
),

flattened_line_items AS (
    SELECT
        r.shopify_order_id,
        r.shopify_order_gid,
        r.order_name,
        r.refund_gid,
        r.refund_id,
        r.refund_created_at,

        -- Line Item reference
        rli.value:node:lineItem:id::STRING AS original_line_item_gid,
        REGEXP_REPLACE(rli.value:node:lineItem:id::STRING, '^gid://shopify/LineItem/', '') AS original_line_item_id,

        -- Refund line item details
        TRY_CAST(rli.value:node:quantity::NUMBER AS INTEGER) AS refund_quantity,
        TRY_CAST(rli.value:node:subtotalSet:shopMoney:amount::STRING AS DECIMAL(18,2)) AS refund_subtotal,
        rli.value:node:subtotalSet:shopMoney:currencyCode::STRING AS currency_code,

        -- Restock type: CANCEL, RETURN, NO_RESTOCK, LEGACY_RESTOCK
        rli.value:node:restockType::STRING AS restock_type,

        -- Derived flags
        CASE
            WHEN rli.value:node:restockType::STRING = 'RETURN' THEN TRUE
            ELSE FALSE
        END AS is_return,

        CASE
            WHEN rli.value:node:restockType::STRING = 'CANCEL' THEN TRUE
            ELSE FALSE
        END AS is_cancellation,

        CASE
            WHEN rli.value:node:restockType::STRING = 'NO_RESTOCK' THEN TRUE
            ELSE FALSE
        END AS is_no_restock,

        -- Index within refund
        rli.index AS line_item_sequence,

        r._loaded_at

    FROM refunds r,
    LATERAL FLATTEN(input => r.refund_line_items_raw:edges) rli
)

SELECT
    -- Keys
    shopify_order_id,
    shopify_order_gid,
    order_name,
    refund_gid,
    refund_id,
    original_line_item_gid,
    original_line_item_id,

    -- Refund details
    refund_created_at,
    refund_quantity,
    refund_subtotal,
    currency_code,

    -- Restock classification
    restock_type,
    is_return,
    is_cancellation,
    is_no_restock,

    -- Sequence
    line_item_sequence,

    -- Metadata
    _loaded_at

FROM flattened_line_items
