{{
  config(
    materialized='table',
    tags=['silver', 'fact', 'orders'],
    unique_key='order_key'
  )
}}

{#
  Silver Fact Table: Orders

  Grain: One row per order
  Primary Key: order_key (surrogate)
  Business Key: shopify_order_id

  Business Rules Applied:
  - SR01: Gross/Net sales
  - SR04: Cancellation
  - SR07: Confirmation status
#}

WITH enriched_orders AS (
    SELECT * FROM {{ ref('int_orders_enriched') }}
),

-- SR05: Aggregate refund data from silver_fact_refunds
order_refund_summary AS (
    SELECT
        shopify_order_id,
        COUNT(*) AS refund_count,
        SUM(total_refunded_amount) AS total_refunded_amount,
        SUM(refund_product_amount) AS refund_product_total,
        SUM(refund_shipping_amount) AS refund_shipping_total,
        SUM(return_amount) AS return_total,
        SUM(cancellation_amount) AS cancellation_total,
        MIN(refund_created_at) AS first_refund_at,
        MAX(refund_created_at) AS last_refund_at,
        MAX(has_returns) AS has_any_returns,
        MAX(has_cancellations) AS has_any_cancellations
    FROM {{ ref('silver_fact_refunds') }}
    GROUP BY shopify_order_id
),

-- Aggregate subscription info from line items
line_item_subscription_agg AS (
    SELECT
        shopify_order_id,

        -- Count of subscription line items
        SUM(CASE WHEN is_subscription THEN 1 ELSE 0 END) AS subscription_line_count,
        COUNT(*) AS total_line_count,

        -- Has any subscription item
        MAX(CASE WHEN is_subscription THEN 1 ELSE 0 END) = 1 AS has_subscription_items,

        -- Purchase type breakdown
        SUM(CASE WHEN purchase_type = 'subscription_first' THEN 1 ELSE 0 END) AS subscription_first_count,
        SUM(CASE WHEN purchase_type = 'subscription_recurring' THEN 1 ELSE 0 END) AS subscription_recurring_count,
        SUM(CASE WHEN purchase_type = 'one_time' THEN 1 ELSE 0 END) AS one_time_count,

        -- Sales by purchase type
        SUM(CASE WHEN purchase_type = 'subscription_first' THEN net_line_sales ELSE 0 END) AS subscription_first_sales,
        SUM(CASE WHEN purchase_type = 'subscription_recurring' THEN net_line_sales ELSE 0 END) AS subscription_recurring_sales,
        SUM(CASE WHEN purchase_type = 'one_time' THEN net_line_sales ELSE 0 END) AS one_time_sales

    FROM {{ ref('int_line_items_enriched') }}
    GROUP BY shopify_order_id
),

final AS (
    SELECT
        -- Surrogate key
        {{ dbt_utils.generate_surrogate_key(['eo.shopify_order_id']) }} AS order_key,

        -- Business keys
        eo.shopify_order_id,
        eo.shopify_order_gid,
        eo.order_name,

        -- Timestamps
        eo.created_at_utc,
        eo.created_at_jst,
        eo.updated_at_utc,
        eo.cancelled_at_utc,

        -- Date dimensions
        eo.order_date_jst,
        eo.order_month_jst,
        eo.order_week_jst,
        eo.order_hour_jst,
        eo.order_day_of_week,

        -- Status
        eo.display_financial_status,
        eo.display_fulfillment_status,
        eo.cancel_reason,
        eo.is_cancelled,
        eo.is_confirmed,

        -- SR01: Sales amounts
        eo.gross_sales_amount,
        eo.current_total_price,
        eo.current_subtotal_price,
        eo.discount_amount,
        eo.tax_amount,
        eo.shipping_amount,
        eo.net_product_sales,
        eo.net_total_sales,

        -- Policy calculation base columns (for revenue governance)
        eo.current_subtotal_price + eo.tax_amount AS product_sales_tax_incl,
        eo.current_subtotal_price AS product_sales_tax_excl,
        eo.shipping_amount AS shipping_revenue,

        -- SR05: Refund summary (from silver_fact_refunds - real data)
        COALESCE(rf.total_refunded_amount, 0) AS refunded_amount,
        COALESCE(rf.refund_product_total, 0) AS refund_product,
        COALESCE(rf.refund_shipping_total, 0) AS refund_shipping,
        COALESCE(rf.return_total, 0) AS refund_return_amount,
        COALESCE(rf.cancellation_total, 0) AS refund_cancellation_amount,
        COALESCE(rf.refund_count, 0) AS refund_count,
        rf.first_refund_at,
        rf.last_refund_at,
        COALESCE(rf.has_any_returns, FALSE) AS has_returns,
        COALESCE(rf.has_any_cancellations, FALSE) AS has_cancellations,

        -- Discount info
        eo.discount_code,
        eo.discount_code_count,

        -- Customer FK
        eo.customer_gid,
        eo.customer_email,
        eo.is_marketing_excluded,

        -- ==============================================
        -- Subscription Summary (SR06)
        -- Aggregated from line items
        -- ==============================================
        COALESCE(sub.has_subscription_items, FALSE) AS has_subscription_items,
        COALESCE(sub.subscription_line_count, 0) AS subscription_line_count,
        COALESCE(sub.total_line_count, 0) AS total_line_count,
        COALESCE(sub.subscription_first_count, 0) AS subscription_first_count,
        COALESCE(sub.subscription_recurring_count, 0) AS subscription_recurring_count,
        COALESCE(sub.one_time_count, 0) AS one_time_count,
        COALESCE(sub.subscription_first_sales, 0) AS subscription_first_sales,
        COALESCE(sub.subscription_recurring_sales, 0) AS subscription_recurring_sales,
        COALESCE(sub.one_time_sales, 0) AS one_time_sales,

        -- Order type classification
        CASE
            WHEN sub.subscription_first_count > 0 AND sub.subscription_recurring_count = 0 AND sub.one_time_count = 0
                THEN 'subscription_first_only'
            WHEN sub.subscription_recurring_count > 0 AND sub.subscription_first_count = 0 AND sub.one_time_count = 0
                THEN 'subscription_recurring_only'
            WHEN sub.one_time_count > 0 AND sub.subscription_line_count = 0
                THEN 'one_time_only'
            WHEN (sub.subscription_line_count > 0 AND sub.one_time_count > 0)
                OR (sub.subscription_first_count > 0 AND sub.subscription_recurring_count > 0)
                THEN 'mixed'
            ELSE 'one_time_only'
        END AS order_subscription_type,

        -- Metadata
        eo._loaded_at AS dw_loaded_at,
        eo._source AS dw_source,
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM enriched_orders eo
    LEFT JOIN order_refund_summary rf ON eo.shopify_order_id = rf.shopify_order_id
    LEFT JOIN line_item_subscription_agg sub ON eo.shopify_order_id = sub.shopify_order_id
)

SELECT * FROM final
