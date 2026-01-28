{{
  config(
    materialized='table',
    tags=['silver', 'fact', 'line_items'],
    unique_key='line_item_key'
  )
}}

{#
  Silver Fact Table: Line Items

  Grain: One row per line item per order
  Primary Key: line_item_key (surrogate)
  Business Key: line_item_gid

  Business Rules Applied:
  - SR01: Line item level sales
  - SR02: Line item discounts
  - SR06: Subscription first/recurring classification

  ============================================
  Calculation Logic Documentation
  ============================================

  ## 1. Purchase Type (purchase_type)

  Source API: orders.lineItems.sellingPlanAllocation
  Fields used:
    - sellingPlan.id (subscription plan identifier)
    - priceAdjustments[].position (purchase sequence indicator)

  Logic:
    - 'one_time': selling_plan_id IS NULL
      → 通常購入（定期購入プランなし）

    - 'subscription_first': selling_plan_id IS NOT NULL AND price_adjustment_position = 1
      → 定期初回購入（初回割引適用時など）

    - 'subscription_recurring': selling_plan_id IS NOT NULL AND (position > 1 OR position IS NULL)
      → 定期継続購入（2回目以降）

  Why:
    Shopifyの定期購入では、priceAdjustments配列のposition値が購入回数を示す。
    position=1は初回購入を意味し、初回限定の価格調整が適用される。
    継続購入ではpositionが2以上になるか、調整がない場合はNULLとなる。

  ## 2. Subscription Metrics

  Source API: orders.lineItems.sellingPlanAllocation.sellingPlan.billingPolicy

  Fields:
    - interval: 課金間隔単位（DAY/WEEK/MONTH/YEAR）
    - intervalCount: 課金間隔数
    - minCycles: 最低継続回数
    - maxCycles: 最大継続回数

  billing_frequency: "{intervalCount} {interval}"
    Example: "1 MONTH" = 月1回、"2 WEEK" = 2週間ごと

  ## 3. Line Item Sales Calculation

  Source API: orders.lineItems

  - original_total: originalTotalSet.shopMoney.amount
    → 定価合計（割引前）

  - discounted_total: discountedTotalSet.shopMoney.amount
    → 割引後合計（実際の請求額）

  - discount_allocated: SUM(discountAllocations[].allocatedAmountSet.shopMoney.amount)
    → このラインアイテムに按分された割引額

  - net_line_sales = discounted_total
    → 純売上（返金前）

  Note: 返金によるライン別調整は refunds.refundLineItems で取得可能
#}

WITH enriched_line_items AS (
    SELECT * FROM {{ ref('int_line_items_enriched') }}
),

final AS (
    SELECT
        -- Surrogate key
        {{ dbt_utils.generate_surrogate_key(['line_item_gid']) }} AS line_item_key,

        -- Business keys
        line_item_gid,
        shopify_order_id,
        shopify_order_gid,
        order_name,
        line_item_index,

        -- Order FK (for joining to silver_fact_orders)
        {{ dbt_utils.generate_surrogate_key(['shopify_order_id']) }} AS order_key,

        -- Order context
        order_created_at_jst,
        order_date_jst,
        is_cancelled,

        -- Product identifiers
        product_gid,
        variant_gid,
        title AS product_title,
        sku,
        variant_sku,
        variant_barcode,
        vendor,
        product_type,

        -- Quantity
        quantity,

        -- Sales amounts (SR01)
        original_total AS gross_line_sales,
        discounted_total AS net_line_sales,
        discount_allocated AS line_discount_amount,

        -- ==============================================
        -- Subscription Classification (SR06)
        -- ==============================================
        is_subscription,
        purchase_type,
        is_subscription_start,

        -- Subscription details
        selling_plan_id,
        selling_plan_name,
        billing_frequency,
        selling_plan_interval,
        selling_plan_interval_count,
        selling_plan_min_cycles,
        selling_plan_max_cycles,

        -- Checkout charge (for subscription pricing analysis)
        checkout_charge_amount,
        checkout_charge_currency,

        -- Price adjustment position (for advanced analysis)
        price_adjustment_position,

        -- Metadata
        _loaded_at AS dw_loaded_at,
        _source AS dw_source,
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM enriched_line_items
)

SELECT * FROM final
