{{
  config(
    materialized='view',
    tags=['intermediate', 'line_items']
  )
}}

{#
  Intermediate model: Line Items with subscription classification

  Business Rules Applied:
  - SR06: Subscription first/recurring detection
  - Price adjustment position logic

  Calculation Logic:
  ==================
  Purchase Type Determination:
  1. If selling_plan_id IS NULL → 'one_time' (通常購入)
  2. If selling_plan_id IS NOT NULL:
     - price_adjustment_position = 1 → 'subscription_first' (定期初回)
     - price_adjustment_position > 1 or NULL → 'subscription_recurring' (定期継続)

  Note: position=1 indicates the first occurrence in the subscription cycle.
  Subsequent orders will have higher position values or may not have
  the adjustment at all depending on the selling plan configuration.

  API Source:
  - sellingPlanAllocation.priceAdjustments[].position
  - sellingPlanAllocation.sellingPlan.billingPolicy
#}

WITH line_items AS (
    SELECT * FROM {{ ref('stg_shopify_line_items') }}
),

orders AS (
    SELECT
        shopify_order_id,
        created_at_jst,
        order_date_jst,
        is_cancelled
    FROM {{ ref('int_orders_enriched') }}
),

enriched AS (
    SELECT
        -- Keys
        li.shopify_order_id,
        li.shopify_order_gid,
        li.order_name,
        li.line_item_gid,
        li.line_item_index,

        -- Order context
        o.created_at_jst AS order_created_at_jst,
        o.order_date_jst,
        o.is_cancelled,

        -- Product info
        li.title,
        li.sku,
        li.quantity,
        li.variant_gid,
        li.variant_sku,
        li.variant_barcode,
        li.product_gid,
        li.vendor,
        li.product_type,

        -- Pricing
        li.original_total,
        li.discounted_total,
        li.discount_allocated,
        li.original_total - li.discounted_total AS line_discount_amount,

        -- ==============================================
        -- Subscription fields
        -- ==============================================
        li.selling_plan_id,
        li.selling_plan_name,
        li.selling_plan_interval,
        li.selling_plan_interval_count,
        li.selling_plan_min_cycles,
        li.selling_plan_max_cycles,
        li.checkout_charge_amount,
        li.checkout_charge_currency,
        li.price_adjustment_position,

        -- Is subscription flag
        CASE WHEN li.selling_plan_id IS NOT NULL THEN TRUE ELSE FALSE END AS is_subscription,

        -- ==============================================
        -- Purchase Type Classification
        -- Logic:
        --   - one_time: 通常購入（定期購入プランなし）
        --   - subscription_first: 定期初回（position=1）
        --   - subscription_recurring: 定期継続（position>1 or position is null with selling plan）
        -- ==============================================
        CASE
            WHEN li.selling_plan_id IS NULL THEN 'one_time'
            WHEN li.price_adjustment_position = 1 THEN 'subscription_first'
            ELSE 'subscription_recurring'
        END AS purchase_type,

        -- Subscription start flag (for cohort analysis)
        CASE
            WHEN li.selling_plan_id IS NOT NULL AND li.price_adjustment_position = 1 THEN TRUE
            ELSE FALSE
        END AS is_subscription_start,

        -- Billing frequency description
        CASE
            WHEN li.selling_plan_interval IS NOT NULL THEN
                li.selling_plan_interval_count::STRING || ' ' || li.selling_plan_interval
            ELSE NULL
        END AS billing_frequency,

        -- Net line sales (used for aggregation in silver_fact_orders)
        li.discounted_total AS net_line_sales,

        -- Metadata
        li._loaded_at,
        li._source

    FROM line_items li
    LEFT JOIN orders o ON li.shopify_order_id = o.shopify_order_id
)

SELECT * FROM enriched
