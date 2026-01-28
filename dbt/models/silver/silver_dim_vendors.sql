{{
  config(
    materialized='table',
    tags=['silver', 'dimension', 'vendors', 'sr08'],
    unique_key='vendor_key'
  )
}}

{#
  Silver Dimension Table: Vendors

  Grain: One row per vendor
  Primary Key: vendor_key (surrogate)
  Business Key: vendor_name

  SR08: Brand/Vendor master data
  Derived from products - no separate vendor API in Shopify
#}

WITH products AS (
    SELECT * FROM {{ ref('silver_dim_products') }}
),

-- Aggregate vendor-level stats from products
vendor_stats AS (
    SELECT
        vendor,
        brand,

        -- Product counts
        COUNT(*) AS total_product_count,
        SUM(CASE WHEN is_active THEN 1 ELSE 0 END) AS active_product_count,
        SUM(CASE WHEN is_archived THEN 1 ELSE 0 END) AS archived_product_count,
        SUM(CASE WHEN is_draft THEN 1 ELSE 0 END) AS draft_product_count,

        -- Variant counts
        SUM(variant_count) AS total_variant_count,

        -- Price stats
        MIN(min_price) AS min_price,
        MAX(max_price) AS max_price,
        AVG(min_price) AS avg_min_price,

        -- Inventory
        SUM(total_inventory) AS total_inventory,
        SUM(CASE WHEN is_in_stock THEN 1 ELSE 0 END) AS in_stock_product_count,

        -- Category distribution
        COUNT(DISTINCT category_level_1) AS category_count,
        LISTAGG(DISTINCT category_level_1, ', ') WITHIN GROUP (ORDER BY category_level_1) AS categories,

        -- Product type distribution
        COUNT(DISTINCT product_type) AS product_type_count,

        -- Timestamps
        MIN(created_at_utc) AS first_product_created_at,
        MAX(created_at_utc) AS last_product_created_at,
        MAX(updated_at_utc) AS last_product_updated_at

    FROM products
    WHERE vendor IS NOT NULL AND TRIM(vendor) != ''
    GROUP BY vendor, brand
),

final AS (
    SELECT
        -- Surrogate key
        {{ dbt_utils.generate_surrogate_key(['vendor']) }} AS vendor_key,

        -- Business key
        vendor AS vendor_name,
        brand AS brand_name,

        -- Is brand different from vendor?
        CASE WHEN brand != vendor THEN TRUE ELSE FALSE END AS has_custom_brand,

        -- Product stats
        total_product_count,
        active_product_count,
        archived_product_count,
        draft_product_count,
        total_variant_count,

        -- Price stats
        min_price,
        max_price,
        avg_min_price,
        max_price - min_price AS price_range,

        -- Inventory
        total_inventory,
        in_stock_product_count,
        ROUND(in_stock_product_count::FLOAT / NULLIF(total_product_count, 0) * 100, 2) AS in_stock_percentage,

        -- Categories
        category_count,
        categories,
        product_type_count,

        -- Vendor status
        CASE
            WHEN active_product_count > 0 THEN 'active'
            WHEN draft_product_count > 0 AND active_product_count = 0 THEN 'draft_only'
            ELSE 'inactive'
        END AS vendor_status,

        -- Timestamps
        first_product_created_at,
        last_product_created_at,
        last_product_updated_at,

        -- Metadata
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM vendor_stats
)

SELECT * FROM final
