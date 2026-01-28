-- Test: No orphan line items (line items without parent order)
-- Severity: error
-- Description: All line items must have a corresponding order in silver_fact_orders

SELECT
    li.line_item_key,
    li.shopify_order_id,
    li.shopify_line_item_id
FROM {{ ref('silver_fact_line_items') }} li
LEFT JOIN {{ ref('silver_fact_orders') }} o
    ON li.order_key = o.order_key
WHERE o.order_key IS NULL
