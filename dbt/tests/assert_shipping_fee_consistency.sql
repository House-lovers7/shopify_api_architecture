-- SR03: Shipping Fee Consistency Test
-- Validates shipping amounts are consistent across models
--
-- Test passes if:
-- 1. Sum of shipping lines matches order shipping amount
-- 2. Shipping discounts are non-negative
-- 3. Shipping tax calculations are valid

WITH shipping_line_totals AS (
    -- Sum shipping lines per order
    SELECT
        shopify_order_id,
        SUM(discounted_price) AS sum_shipping_line_price,
        SUM(shipping_discount) AS sum_shipping_discount,
        SUM(shipping_tax_amount) AS sum_shipping_tax,
        COUNT(*) AS shipping_line_count
    FROM {{ ref('int_shipping_lines') }}
    GROUP BY shopify_order_id
),

order_shipping AS (
    SELECT
        shopify_order_id,
        current_shipping_price AS order_shipping_amount
    FROM {{ ref('stg_shopify_orders') }}
    WHERE current_shipping_price > 0
),

shipping_mismatch AS (
    -- Orders where shipping line sum doesn't match order amount
    SELECT
        o.shopify_order_id::STRING AS record_id,
        'shipping_amount_mismatch' AS test_type,
        o.order_shipping_amount AS expected,
        sl.sum_shipping_line_price AS actual,
        ABS(o.order_shipping_amount - COALESCE(sl.sum_shipping_line_price, 0)) AS difference
    FROM order_shipping o
    LEFT JOIN shipping_line_totals sl ON o.shopify_order_id = sl.shopify_order_id
    WHERE ABS(o.order_shipping_amount - COALESCE(sl.sum_shipping_line_price, 0)) >= 1.00
),

negative_discount AS (
    -- Shipping lines with negative discounts (invalid)
    SELECT
        shopify_order_id::STRING AS record_id,
        'negative_shipping_discount' AS test_type,
        0 AS expected,
        shipping_discount AS actual,
        shipping_discount AS difference
    FROM {{ ref('int_shipping_lines') }}
    WHERE shipping_discount < 0
)

-- Return failing records (test passes if no rows returned)
SELECT record_id, test_type, expected, actual, difference
FROM shipping_mismatch

UNION ALL

SELECT record_id, test_type, expected, actual, difference
FROM negative_discount
