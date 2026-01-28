{{
  config(
    materialized='view',
    tags=['staging', 'shopify', 'products', 'sr08']
  )
}}

{#
  Staging model for Shopify Products
  Extracts and flattens JSON from Bronze layer

  Source: bronze_shopify_products
  Grain: One row per product

  SR08: Brand/Product master data
#}

WITH source AS (
    SELECT
        shopify_product_id,
        raw_json,
        _loaded_at,
        _source,
        -- Deduplication: latest record per product
        ROW_NUMBER() OVER (
            PARTITION BY shopify_product_id
            ORDER BY _loaded_at DESC
        ) AS _row_num
    FROM {{ source('bronze', 'bronze_shopify_products') }}
),

deduplicated AS (
    SELECT * FROM source WHERE _row_num = 1
),

extracted AS (
    SELECT
        -- Keys
        shopify_product_id,
        raw_json:id::STRING AS product_gid,
        raw_json:legacyResourceId::STRING AS legacy_product_id,

        -- Basic info
        raw_json:title::STRING AS product_title,
        raw_json:handle::STRING AS product_handle,
        raw_json:status::STRING AS product_status,
        raw_json:productType::STRING AS product_type,

        -- SR08: Brand/Vendor
        raw_json:vendor::STRING AS vendor,

        -- Tags (for categorization)
        raw_json:tags AS tags_array,

        -- Timestamps
        TRY_TO_TIMESTAMP_NTZ(raw_json:createdAt::STRING) AS created_at_utc,
        TRY_TO_TIMESTAMP_NTZ(raw_json:updatedAt::STRING) AS updated_at_utc,

        -- Variants array (for further flattening)
        raw_json:variants AS variants_raw,

        -- Metafields (for brand info and custom attributes)
        raw_json:metafields AS metafields_raw,

        -- Derived: Tag list as string
        ARRAY_TO_STRING(raw_json:tags, ', ')::STRING AS tags_string,

        -- Derived: Variant count
        ARRAY_SIZE(raw_json:variants:edges) AS variant_count,

        -- Metadata
        _loaded_at,
        _source

    FROM deduplicated
),

-- Flatten variants for product-level aggregation
variant_summary AS (
    SELECT
        shopify_product_id,

        -- Price range
        MIN(TRY_CAST(v.value:node:price::STRING AS DECIMAL(18,2))) AS min_price,
        MAX(TRY_CAST(v.value:node:price::STRING AS DECIMAL(18,2))) AS max_price,

        -- Inventory
        SUM(TRY_CAST(v.value:node:inventoryQuantity::NUMBER AS INTEGER)) AS total_inventory,

        -- SKU list
        LISTAGG(DISTINCT v.value:node:sku::STRING, ', ') WITHIN GROUP (ORDER BY v.value:node:sku::STRING) AS sku_list

    FROM extracted e,
    LATERAL FLATTEN(input => e.variants_raw:edges, outer => true) v
    GROUP BY shopify_product_id
),

-- Extract brand from metafields (common patterns)
brand_extraction AS (
    SELECT
        e.shopify_product_id,

        -- Try common metafield patterns for brand
        MAX(CASE
            WHEN m.value:node:namespace::STRING = 'custom' AND m.value:node:key::STRING = 'brand'
            THEN m.value:node:value::STRING
            WHEN m.value:node:namespace::STRING = 'product' AND m.value:node:key::STRING = 'brand'
            THEN m.value:node:value::STRING
            WHEN m.value:node:namespace::STRING = 'global' AND m.value:node:key::STRING = 'brand'
            THEN m.value:node:value::STRING
            ELSE NULL
        END) AS brand_from_metafield

    FROM extracted e,
    LATERAL FLATTEN(input => e.metafields_raw:edges, outer => true) m
    GROUP BY e.shopify_product_id
)

SELECT
    -- Keys
    e.shopify_product_id,
    e.product_gid,
    e.legacy_product_id,

    -- Basic info
    e.product_title,
    e.product_handle,
    e.product_status,
    e.product_type,

    -- Brand/Vendor (prefer metafield brand, fallback to vendor)
    e.vendor,
    b.brand_from_metafield,
    COALESCE(b.brand_from_metafield, e.vendor) AS brand,

    -- Tags
    e.tags_array,
    e.tags_string,

    -- Timestamps
    e.created_at_utc,
    e.updated_at_utc,

    -- Variant summary
    e.variant_count,
    vs.min_price,
    vs.max_price,
    vs.total_inventory,
    vs.sku_list,

    -- Raw data
    e.variants_raw,
    e.metafields_raw,

    -- Metadata
    e._loaded_at,
    e._source

FROM extracted e
LEFT JOIN variant_summary vs ON e.shopify_product_id = vs.shopify_product_id
LEFT JOIN brand_extraction b ON e.shopify_product_id = b.shopify_product_id
