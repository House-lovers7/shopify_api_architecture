{{
  config(
    materialized='table',
    tags=['silver', 'dimension', 'products', 'sr08'],
    unique_key='product_key'
  )
}}

{#
  Silver Dimension Table: Products

  Grain: One row per product
  Primary Key: product_key (surrogate)
  Business Key: shopify_product_id

  SR08: Brand/Product master data
#}

WITH staged_products AS (
    SELECT * FROM {{ ref('stg_shopify_products') }}
),

-- Extract first-level category from product_type
categorized AS (
    SELECT
        *,
        -- Parse product_type hierarchy (if exists)
        SPLIT_PART(product_type, ' > ', 1) AS category_level_1,
        SPLIT_PART(product_type, ' > ', 2) AS category_level_2,
        SPLIT_PART(product_type, ' > ', 3) AS category_level_3
    FROM staged_products
),

final AS (
    SELECT
        -- Surrogate key
        {{ dbt_utils.generate_surrogate_key(['shopify_product_id']) }} AS product_key,

        -- Business keys
        shopify_product_id,
        product_gid,
        legacy_product_id,

        -- Product info
        product_title,
        product_handle,
        product_status,
        product_type,

        -- Category hierarchy
        category_level_1,
        NULLIF(category_level_2, '') AS category_level_2,
        NULLIF(category_level_3, '') AS category_level_3,

        -- Brand/Vendor (SR08)
        vendor,
        brand_from_metafield,
        brand,

        -- Tags
        tags_array,
        tags_string,

        -- Variant info
        variant_count,
        min_price,
        max_price,
        max_price - min_price AS price_range,
        total_inventory,
        sku_list,

        -- Status flags
        CASE WHEN product_status = 'ACTIVE' THEN TRUE ELSE FALSE END AS is_active,
        CASE WHEN product_status = 'ARCHIVED' THEN TRUE ELSE FALSE END AS is_archived,
        CASE WHEN product_status = 'DRAFT' THEN TRUE ELSE FALSE END AS is_draft,
        CASE WHEN total_inventory > 0 THEN TRUE ELSE FALSE END AS is_in_stock,

        -- Timestamps
        created_at_utc,
        updated_at_utc,
        DATE(created_at_utc) AS created_date,

        -- Metadata
        _loaded_at AS dw_loaded_at,
        _source AS dw_source,
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM categorized
)

SELECT * FROM final
