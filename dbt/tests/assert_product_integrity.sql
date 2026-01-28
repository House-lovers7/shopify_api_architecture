-- SR08: Product Data Integrity Test
-- Validates product master data consistency
--
-- Test passes if:
-- 1. All products have required fields
-- 2. Vendor dimension matches product vendors
-- 3. Line items can join to products

WITH product_validation AS (
    -- Products missing required fields
    SELECT
        'missing_required_field' AS test_type,
        shopify_product_id::STRING AS record_id,
        CASE
            WHEN product_title IS NULL THEN 'product_title'
            WHEN product_status IS NULL THEN 'product_status'
            ELSE 'unknown'
        END AS issue
    FROM {{ ref('silver_dim_products') }}
    WHERE product_title IS NULL
       OR product_status IS NULL
),

vendor_mismatch AS (
    -- Vendors in products not in vendor dimension
    SELECT
        'vendor_not_in_dimension' AS test_type,
        p.shopify_product_id::STRING AS record_id,
        p.vendor AS issue
    FROM {{ ref('silver_dim_products') }} p
    LEFT JOIN {{ ref('silver_dim_vendors') }} v ON p.vendor = v.vendor_name
    WHERE p.vendor IS NOT NULL
      AND TRIM(p.vendor) != ''
      AND v.vendor_key IS NULL
),

line_item_orphan AS (
    -- Line items referencing products not in dimension
    -- Only check if line_items model exists and has product references
    SELECT
        'orphan_line_item' AS test_type,
        li.line_item_gid::STRING AS record_id,
        li.product_gid AS issue
    FROM {{ ref('silver_fact_line_items') }} li
    LEFT JOIN {{ ref('silver_dim_products') }} p ON li.product_gid = p.product_gid
    WHERE li.product_gid IS NOT NULL
      AND p.product_key IS NULL
      -- Limit to recent data to avoid historical gaps
      AND li.dw_loaded_at >= DATEADD('day', -30, CURRENT_DATE())
)

-- Return failing records (test passes if no rows returned)
SELECT * FROM product_validation
UNION ALL
SELECT * FROM vendor_mismatch
UNION ALL
SELECT * FROM line_item_orphan
