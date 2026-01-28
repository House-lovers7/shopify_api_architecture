-- SR03: Transaction Fee Consistency Test
-- Validates transaction and fee data
--
-- Test passes if:
-- 1. Successful transactions have valid amounts
-- 2. Fee rates are within reasonable bounds
-- 3. Transaction kinds are valid

WITH transaction_validation AS (
    -- Successful transactions with zero or negative amounts
    SELECT
        'invalid_transaction_amount' AS test_type,
        transaction_id AS record_id,
        shopify_order_id::STRING AS order_id,
        transaction_amount AS amount,
        transaction_kind AS kind
    FROM {{ ref('int_transactions') }}
    WHERE is_success
      AND transaction_kind IN ('SALE', 'CAPTURE')
      AND transaction_amount <= 0
),

fee_rate_validation AS (
    -- Fee rates that are unusually high (> 10%)
    SELECT
        'high_fee_rate' AS test_type,
        transaction_id AS record_id,
        shopify_order_id::STRING AS order_id,
        fee_rate_percentage AS amount,
        payment_gateway AS kind
    FROM {{ ref('int_transactions') }}
    WHERE is_success
      AND fee_rate_percentage > 10.0  -- 10% is very high for payment processing
      AND total_fee_amount > 0
),

invalid_kind AS (
    -- Unknown transaction kinds
    SELECT
        'invalid_transaction_kind' AS test_type,
        transaction_id AS record_id,
        shopify_order_id::STRING AS order_id,
        0 AS amount,
        transaction_kind AS kind
    FROM {{ ref('int_transactions') }}
    WHERE transaction_kind NOT IN (
        'SALE', 'CAPTURE', 'REFUND', 'VOID', 'AUTHORIZATION',
        'CHANGE', 'EMV_AUTHORIZATION', 'SUGGESTED_REFUND'
    )
)

-- Return failing records (test passes if no rows returned)
SELECT test_type, record_id, order_id, amount, kind
FROM transaction_validation

UNION ALL

SELECT test_type, record_id, order_id, amount, kind
FROM fee_rate_validation

UNION ALL

SELECT test_type, record_id, order_id, amount, kind
FROM invalid_kind
