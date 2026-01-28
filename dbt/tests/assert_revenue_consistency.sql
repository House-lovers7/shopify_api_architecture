-- Test: Revenue consistency between line items and orders
-- Severity: warn
-- Description: Sum of line item sales should approximately match order totals
--              (allowing for rounding differences up to 1 JPY per order)

WITH line_item_totals AS (
    SELECT
        order_key,
        SUM(net_line_sales) AS li_total
    FROM {{ ref('silver_fact_line_items') }}
    GROUP BY order_key
),

order_totals AS (
    SELECT
        order_key,
        net_product_sales AS order_total
    FROM {{ ref('silver_fact_orders') }}
),

comparison AS (
    SELECT
        o.order_key,
        COALESCE(li.li_total, 0) AS li_total,
        o.order_total,
        ABS(COALESCE(li.li_total, 0) - o.order_total) AS difference
    FROM order_totals o
    LEFT JOIN line_item_totals li
        ON o.order_key = li.order_key
)

SELECT
    order_key,
    li_total,
    order_total,
    difference
FROM comparison
WHERE difference > 1  -- Allow 1 JPY rounding tolerance
