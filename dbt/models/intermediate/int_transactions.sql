{{
  config(
    materialized='view',
    tags=['intermediate', 'transactions', 'sr03']
  )
}}

{#
  Intermediate model: Transactions
  Flattens transactions array from orders

  Source: stg_shopify_orders
  Grain: One row per transaction

  SR03: Payment and fee tracking
#}

WITH orders_with_transactions AS (
    SELECT
        shopify_order_id,
        shopify_order_gid,
        order_name,
        transactions_raw,
        _loaded_at
    FROM {{ ref('stg_shopify_orders') }}
    WHERE transactions_raw IS NOT NULL
      AND ARRAY_SIZE(transactions_raw) > 0
),

flattened_transactions AS (
    SELECT
        o.shopify_order_id,
        o.shopify_order_gid,
        o.order_name,

        -- Transaction ID
        t.value:id::STRING AS transaction_gid,
        REGEXP_REPLACE(t.value:id::STRING, '^gid://shopify/OrderTransaction/', '') AS transaction_id,

        -- Transaction details
        t.value:kind::STRING AS transaction_kind,
        t.value:status::STRING AS transaction_status,
        t.value:gateway::STRING AS payment_gateway,

        -- Amount
        TRY_CAST(t.value:amountSet:shopMoney:amount::STRING AS DECIMAL(18,2)) AS transaction_amount,
        t.value:amountSet:shopMoney:currencyCode::STRING AS currency_code,

        -- Fees (nested array)
        t.value:fees AS fees_raw,

        -- Sequence
        t.index AS transaction_sequence,

        o._loaded_at

    FROM orders_with_transactions o,
    LATERAL FLATTEN(input => o.transactions_raw) t
),

-- Calculate fees per transaction
transaction_with_fees AS (
    SELECT
        ft.*,

        -- Total fees
        (
            SELECT COALESCE(SUM(TRY_CAST(f.value:amount:amount::STRING AS DECIMAL(18,2))), 0)
            FROM LATERAL FLATTEN(input => ft.fees_raw, outer => true) f
        ) AS total_fee_amount,

        -- Fee count
        (
            SELECT COUNT(*)
            FROM LATERAL FLATTEN(input => ft.fees_raw, outer => true) f
            WHERE f.value IS NOT NULL
        ) AS fee_count,

        -- Fee types (comma-separated)
        (
            SELECT LISTAGG(DISTINCT f.value:type::STRING, ', ')
            FROM LATERAL FLATTEN(input => ft.fees_raw, outer => true) f
            WHERE f.value:type IS NOT NULL
        ) AS fee_types

    FROM flattened_transactions ft
)

SELECT
    -- Keys
    shopify_order_id,
    shopify_order_gid,
    order_name,
    transaction_gid,
    transaction_id,

    -- Transaction details
    transaction_kind,
    transaction_status,
    payment_gateway,
    transaction_sequence,

    -- Amounts
    transaction_amount,
    currency_code,

    -- Fees (SR03)
    total_fee_amount,
    fee_count,
    fee_types,

    -- Fee rate calculation (fee as percentage of transaction)
    CASE
        WHEN transaction_amount > 0
        THEN ROUND(total_fee_amount / transaction_amount * 100, 4)
        ELSE 0
    END AS fee_rate_percentage,

    -- Transaction type flags
    transaction_kind = 'SALE' AS is_sale,
    transaction_kind = 'CAPTURE' AS is_capture,
    transaction_kind = 'REFUND' AS is_refund,
    transaction_kind = 'VOID' AS is_void,
    transaction_kind = 'AUTHORIZATION' AS is_authorization,

    -- Status flags
    transaction_status = 'SUCCESS' AS is_success,
    transaction_status = 'PENDING' AS is_pending,
    transaction_status = 'FAILURE' AS is_failure,

    -- Has fees flag
    total_fee_amount > 0 AS has_fees,

    -- Raw data
    fees_raw,

    -- Metadata
    _loaded_at

FROM transaction_with_fees
