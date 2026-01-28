-- SR02: Discount Allocation Consistency Test
-- Validates discount amounts are consistent
--
-- Test passes if:
-- 1. Order discount total matches sum of discount applications
-- 2. Line item discount allocations match discount applications
-- 3. Discount codes in orders exist in dimension

WITH order_discount_totals AS (
    -- Sum discount applications per order
    SELECT
        shopify_order_id,
        SUM(COALESCE(discount_amount, 0)) AS sum_discount_applications,
        order_total_discounts
    FROM {{ ref('int_discount_applications') }}
    GROUP BY shopify_order_id, order_total_discounts
),

discount_mismatch AS (
    -- Orders where discount application sum doesn't match order total
    -- Note: Allow tolerance due to rounding
    SELECT
        'discount_total_mismatch' AS test_type,
        shopify_order_id::STRING AS record_id,
        order_total_discounts AS expected,
        sum_discount_applications AS actual
    FROM order_discount_totals
    WHERE ABS(order_total_discounts - sum_discount_applications) >= 1.00
      AND order_total_discounts > 0
),

line_item_discount_check AS (
    -- Compare line item discounts with discount applications targeting LINE_ITEM
    SELECT
        da.shopify_order_id,
        SUM(COALESCE(da.discount_amount, 0)) AS discount_app_line_total
    FROM {{ ref('int_discount_applications') }} da
    WHERE da.targets_line_items = TRUE
    GROUP BY da.shopify_order_id
),

line_item_actual AS (
    SELECT
        shopify_order_id,
        SUM(line_discount_amount) AS actual_line_discount
    FROM {{ ref('int_line_items_enriched') }}
    GROUP BY shopify_order_id
),

line_discount_mismatch AS (
    SELECT
        'line_discount_mismatch' AS test_type,
        lic.shopify_order_id::STRING AS record_id,
        lic.discount_app_line_total AS expected,
        COALESCE(lia.actual_line_discount, 0) AS actual
    FROM line_item_discount_check lic
    LEFT JOIN line_item_actual lia ON lic.shopify_order_id = lia.shopify_order_id
    WHERE ABS(lic.discount_app_line_total - COALESCE(lia.actual_line_discount, 0)) >= 1.00
),

orphan_discount_codes AS (
    -- Discount codes in applications not in dimension
    SELECT DISTINCT
        'orphan_discount_code' AS test_type,
        da.discount_identifier AS record_id,
        NULL AS expected,
        NULL AS actual
    FROM {{ ref('int_discount_applications') }} da
    LEFT JOIN {{ ref('silver_dim_discount_codes') }} dc
        ON da.discount_identifier = dc.discount_identifier
    WHERE da.discount_identifier IS NOT NULL
      AND dc.discount_key IS NULL
)

-- Return failing records (test passes if no rows returned)
SELECT test_type, record_id, expected, actual
FROM discount_mismatch

UNION ALL

SELECT test_type, record_id, expected, actual
FROM line_discount_mismatch

UNION ALL

SELECT test_type, record_id, expected::DECIMAL(18,2), actual::DECIMAL(18,2)
FROM orphan_discount_codes
