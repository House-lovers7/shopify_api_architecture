{{
  config(
    materialized='table',
    tags=['silver', 'fact', 'refunds', 'sr05'],
    unique_key='refund_key'
  )
}}

{#
  Silver Fact Table: Refunds

  Grain: One row per refund
  Primary Key: refund_key (surrogate)
  Business Key: refund_id

  Business Rules Applied:
  - SR05: Refund tracking with product/shipping breakdown
#}

WITH refunds_enriched AS (
    SELECT * FROM {{ ref('int_refunds_enriched') }}
),

-- Aggregate line item details per refund
refund_line_summary AS (
    SELECT
        refund_id,
        SUM(refund_quantity) AS total_refund_quantity,
        SUM(refund_subtotal) AS total_line_subtotal,
        SUM(CASE WHEN is_return THEN refund_subtotal ELSE 0 END) AS return_amount,
        SUM(CASE WHEN is_cancellation THEN refund_subtotal ELSE 0 END) AS cancellation_amount,
        SUM(CASE WHEN is_no_restock THEN refund_subtotal ELSE 0 END) AS no_restock_amount,
        COUNT(*) AS line_item_count,
        SUM(CASE WHEN is_return THEN 1 ELSE 0 END) AS return_line_count,
        SUM(CASE WHEN is_cancellation THEN 1 ELSE 0 END) AS cancellation_line_count
    FROM {{ ref('int_refund_line_items') }}
    GROUP BY refund_id
),

final AS (
    SELECT
        -- Surrogate key
        {{ dbt_utils.generate_surrogate_key(['r.refund_id']) }} AS refund_key,

        -- Business keys
        r.refund_id,
        r.refund_gid,
        r.shopify_order_id,
        r.shopify_order_gid,
        r.order_name,

        -- Timestamps
        r.refund_created_at,
        DATE(r.refund_created_at) AS refund_date,

        -- Refund details
        r.refund_note,
        r.refund_sequence,

        -- Amounts from refund header
        r.total_refunded_amount,
        r.refund_product_amount,
        r.refund_shipping_amount,
        r.currency_code,

        -- Amount validation
        r.amount_discrepancy,
        CASE
            WHEN ABS(r.amount_discrepancy) < 0.01 THEN TRUE
            ELSE FALSE
        END AS is_amount_valid,

        -- Line item aggregates
        COALESCE(ls.total_refund_quantity, 0) AS total_refund_quantity,
        COALESCE(ls.total_line_subtotal, 0) AS total_line_subtotal,
        COALESCE(ls.line_item_count, 0) AS refund_line_item_count,

        -- Restock type breakdown
        COALESCE(ls.return_amount, 0) AS return_amount,
        COALESCE(ls.cancellation_amount, 0) AS cancellation_amount,
        COALESCE(ls.no_restock_amount, 0) AS no_restock_amount,
        COALESCE(ls.return_line_count, 0) AS return_line_count,
        COALESCE(ls.cancellation_line_count, 0) AS cancellation_line_count,

        -- Refund type classification
        CASE
            WHEN r.refund_shipping_amount > 0 AND r.refund_product_amount > 0 THEN 'product_and_shipping'
            WHEN r.refund_shipping_amount > 0 THEN 'shipping_only'
            WHEN r.refund_product_amount > 0 THEN 'product_only'
            ELSE 'adjustment'
        END AS refund_type,

        -- Flags
        r.refund_shipping_amount > 0 AS has_shipping_refund,
        COALESCE(ls.return_line_count, 0) > 0 AS has_returns,
        COALESCE(ls.cancellation_line_count, 0) > 0 AS has_cancellations,

        -- Metadata
        r._loaded_at AS dw_loaded_at,
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM refunds_enriched r
    LEFT JOIN refund_line_summary ls ON r.refund_id = ls.refund_id
)

SELECT * FROM final
