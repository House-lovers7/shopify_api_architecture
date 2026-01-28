-- SR05: Refund Consistency Test
-- Validates that refund amounts are consistent across models
--
-- Test passes if:
-- 1. All refunds have valid amount breakdowns (discrepancy < 1.00)
-- 2. Order-level refund totals match sum of individual refunds
-- 3. Refund product + shipping equals total refunded

WITH refund_validation AS (
    SELECT
        refund_id,
        shopify_order_id,
        total_refunded_amount,
        refund_product_amount,
        refund_shipping_amount,
        amount_discrepancy,
        is_amount_valid
    FROM {{ ref('silver_fact_refunds') }}
    WHERE NOT is_amount_valid
      AND ABS(amount_discrepancy) >= 1.00  -- Allow small rounding differences
),

order_refund_mismatch AS (
    -- Check order-level totals match sum of refunds
    SELECT
        o.shopify_order_id,
        o.refunded_amount AS order_refunded_amount,
        COALESCE(SUM(r.total_refunded_amount), 0) AS sum_refund_amount,
        ABS(o.refunded_amount - COALESCE(SUM(r.total_refunded_amount), 0)) AS mismatch_amount
    FROM {{ ref('silver_fact_orders') }} o
    LEFT JOIN {{ ref('silver_fact_refunds') }} r ON o.shopify_order_id = r.shopify_order_id
    WHERE o.refunded_amount > 0
    GROUP BY o.shopify_order_id, o.refunded_amount
    HAVING ABS(o.refunded_amount - COALESCE(SUM(r.total_refunded_amount), 0)) >= 1.00
)

-- Return failing records (test passes if no rows returned)
SELECT
    'refund_amount_invalid' AS test_type,
    refund_id::STRING AS record_id,
    shopify_order_id::STRING AS order_id,
    total_refunded_amount,
    amount_discrepancy AS discrepancy
FROM refund_validation

UNION ALL

SELECT
    'order_refund_mismatch' AS test_type,
    NULL AS record_id,
    shopify_order_id::STRING AS order_id,
    order_refunded_amount AS total_refunded_amount,
    mismatch_amount AS discrepancy
FROM order_refund_mismatch
