{{
  config(
    materialized='view',
    tags=['staging', 'shopify', 'line_items']
  )
}}

{#
  Staging model for Shopify Line Items
  Extracts and flattens line items from order JSON

  Source: bronze_shopify_orders (via line_items array)
  Grain: One row per line item

  API Source:
  - Shopify GraphQL Admin API: orders.lineItems
  - Includes sellingPlanAllocation for subscription detection
#}

WITH orders AS (
    SELECT
        shopify_order_id,
        shopify_order_gid,
        order_name,
        raw_json,
        _loaded_at,
        _source,
        ROW_NUMBER() OVER (
            PARTITION BY shopify_order_id
            ORDER BY _loaded_at DESC
        ) AS _row_num
    FROM {{ source('bronze', 'bronze_shopify_orders') }}
),

deduplicated AS (
    SELECT * FROM orders WHERE _row_num = 1
),

-- Flatten line items array
line_items_flattened AS (
    SELECT
        d.shopify_order_id,
        d.shopify_order_gid,
        d.order_name,
        d._loaded_at,
        d._source,
        li.value AS line_item_json,
        li.index AS line_item_index
    FROM deduplicated d,
    LATERAL FLATTEN(input => d.raw_json:lineItems:edges) li
),

extracted AS (
    SELECT
        -- Order keys
        shopify_order_id,
        shopify_order_gid,
        order_name,

        -- Line item keys
        line_item_json:node:id::STRING AS line_item_gid,
        line_item_index,

        -- Product info
        line_item_json:node:title::STRING AS title,
        line_item_json:node:sku::STRING AS sku,
        line_item_json:node:quantity::INTEGER AS quantity,

        -- Pricing (from MoneyBag.shopMoney)
        TRY_TO_DECIMAL(line_item_json:node:originalTotalSet:shopMoney:amount::STRING, 18, 2) AS original_total,
        TRY_TO_DECIMAL(line_item_json:node:discountedTotalSet:shopMoney:amount::STRING, 18, 2) AS discounted_total,

        -- Variant info
        line_item_json:node:variant:id::STRING AS variant_gid,
        line_item_json:node:variant:sku::STRING AS variant_sku,
        line_item_json:node:variant:barcode::STRING AS variant_barcode,
        line_item_json:node:variant:product:id::STRING AS product_gid,
        line_item_json:node:variant:product:vendor::STRING AS vendor,
        line_item_json:node:variant:product:productType::STRING AS product_type,

        -- Discount allocations (sum of all allocations for this line item)
        (
            SELECT COALESCE(SUM(TRY_TO_DECIMAL(alloc.value:allocatedAmountSet:shopMoney:amount::STRING, 18, 2)), 0)
            FROM LATERAL FLATTEN(input => line_item_json:node:discountAllocations, outer => true) alloc
        ) AS discount_allocated,

        -- ==============================================
        -- Subscription / Selling Plan fields
        -- API Source: lineItems.sellingPlanAllocation
        -- ==============================================

        -- Selling Plan ID & Name
        line_item_json:node:sellingPlanAllocation:sellingPlan:id::STRING AS selling_plan_id,
        line_item_json:node:sellingPlanAllocation:sellingPlan:name::STRING AS selling_plan_name,

        -- Billing Policy (from sellingPlan.billingPolicy)
        line_item_json:node:sellingPlanAllocation:sellingPlan:billingPolicy:interval::STRING AS selling_plan_interval,
        line_item_json:node:sellingPlanAllocation:sellingPlan:billingPolicy:intervalCount::INTEGER AS selling_plan_interval_count,
        line_item_json:node:sellingPlanAllocation:sellingPlan:billingPolicy:minCycles::INTEGER AS selling_plan_min_cycles,
        line_item_json:node:sellingPlanAllocation:sellingPlan:billingPolicy:maxCycles::INTEGER AS selling_plan_max_cycles,

        -- Checkout charge amount (actual charged amount for this purchase)
        TRY_TO_DECIMAL(line_item_json:node:sellingPlanAllocation:checkoutChargeAmount:amount::STRING, 18, 2) AS checkout_charge_amount,
        line_item_json:node:sellingPlanAllocation:checkoutChargeAmount:currencyCode::STRING AS checkout_charge_currency,

        -- First price adjustment position (position=1 means first purchase)
        (
            SELECT MIN(TRY_TO_INTEGER(adj.value:position::STRING))
            FROM LATERAL FLATTEN(input => line_item_json:node:sellingPlanAllocation:priceAdjustments, outer => true) adj
            WHERE adj.value:position IS NOT NULL
        ) AS price_adjustment_position,

        -- Metadata
        _loaded_at,
        _source

    FROM line_items_flattened
)

SELECT * FROM extracted
