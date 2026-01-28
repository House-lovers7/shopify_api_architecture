{{
  config(
    materialized='view',
    tags=['staging', 'shopify']
  )
}}

{#
  Staging model for Shopify Orders
  Extracts and flattens JSON from Bronze layer

  Source: bronze_shopify_orders
  Grain: One row per order
#}

WITH source AS (
    SELECT
        shopify_order_id,
        shopify_order_gid,
        order_name,
        raw_json,
        _loaded_at,
        _source,
        -- Deduplication: latest record per order
        ROW_NUMBER() OVER (
            PARTITION BY shopify_order_id
            ORDER BY _loaded_at DESC
        ) AS _row_num
    FROM {{ source('bronze', 'bronze_shopify_orders') }}
),

deduplicated AS (
    SELECT * FROM source WHERE _row_num = 1
),

extracted AS (
    SELECT
        -- Keys
        shopify_order_id,
        shopify_order_gid,
        order_name,

        -- Timestamps (UTC)
        TRY_TO_TIMESTAMP_NTZ(raw_json:createdAt::STRING) AS created_at_utc,
        TRY_TO_TIMESTAMP_NTZ(raw_json:updatedAt::STRING) AS updated_at_utc,
        TRY_TO_TIMESTAMP_NTZ(raw_json:cancelledAt::STRING) AS cancelled_at_utc,

        -- Timestamps (JST)
        {{ convert_timezone('TRY_TO_TIMESTAMP_NTZ(raw_json:createdAt::STRING)') }} AS created_at_jst,

        -- Status fields
        raw_json:displayFinancialStatus::STRING AS display_financial_status,
        raw_json:displayFulfillmentStatus::STRING AS display_fulfillment_status,
        raw_json:cancelReason::STRING AS cancel_reason,

        -- SR01: Sales amounts (from currentXxx for post-refund values)
        {{ extract_money_amount('raw_json:totalPriceSet') }} AS total_price,
        {{ extract_money_amount('raw_json:currentTotalPriceSet') }} AS current_total_price,
        {{ extract_money_amount('raw_json:currentSubtotalPriceSet') }} AS current_subtotal_price,
        {{ extract_money_amount('raw_json:currentTotalDiscountsSet') }} AS current_total_discounts,
        {{ extract_money_amount('raw_json:currentTotalTaxSet') }} AS current_total_tax,

        -- SR03: Shipping
        {{ extract_money_amount('raw_json:currentShippingPriceSet') }} AS current_shipping_price,

        -- SR02: Discount codes
        raw_json:discountCode::STRING AS discount_code,
        raw_json:discountCodes AS discount_codes_array,

        -- Customer
        raw_json:customer:id::STRING AS customer_gid,
        raw_json:customer:email::STRING AS customer_email,
        raw_json:customer:emailMarketingConsent:marketingState::STRING AS email_marketing_state,
        raw_json:customer:tags AS customer_tags_array,

        -- Nested arrays (for further extraction in downstream models)
        raw_json:lineItems AS line_items_raw,
        raw_json:refunds AS refunds_raw,
        raw_json:transactions AS transactions_raw,
        raw_json:discountApplications AS discount_applications_raw,
        raw_json:shippingLines AS shipping_lines_raw,

        -- Metadata
        _loaded_at,
        _source

    FROM deduplicated
)

SELECT * FROM extracted
