-- Test: Subscription logic consistency
-- Severity: error
-- Description: Validates subscription type classifications are logically consistent

-- Rule 1: If order has subscription_line_count = 0, order_subscription_type must be 'one_time_only'
-- Rule 2: If order has only subscription_first items, type should be 'subscription_first_only' or 'mixed'
-- Rule 3: subscription_first_count + subscription_recurring_count should equal subscription_line_count

SELECT
    order_key,
    shopify_order_id,
    order_subscription_type,
    subscription_line_count,
    subscription_first_count,
    subscription_recurring_count,
    one_time_count,
    'subscription_count_mismatch' AS error_type
FROM {{ ref('silver_fact_orders') }}
WHERE subscription_first_count + subscription_recurring_count != subscription_line_count

UNION ALL

SELECT
    order_key,
    shopify_order_id,
    order_subscription_type,
    subscription_line_count,
    subscription_first_count,
    subscription_recurring_count,
    one_time_count,
    'invalid_one_time_only' AS error_type
FROM {{ ref('silver_fact_orders') }}
WHERE order_subscription_type = 'one_time_only'
  AND subscription_line_count > 0

UNION ALL

SELECT
    order_key,
    shopify_order_id,
    order_subscription_type,
    subscription_line_count,
    subscription_first_count,
    subscription_recurring_count,
    one_time_count,
    'invalid_subscription_first_only' AS error_type
FROM {{ ref('silver_fact_orders') }}
WHERE order_subscription_type = 'subscription_first_only'
  AND (subscription_first_count = 0 OR subscription_recurring_count > 0 OR one_time_count > 0)
