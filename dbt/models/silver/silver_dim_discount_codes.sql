{{
  config(
    materialized='table',
    tags=['silver', 'dimension', 'discounts', 'sr02'],
    unique_key='discount_key'
  )
}}

{#
  Silver Dimension Table: Discount Codes

  Grain: One row per unique discount code/title
  Primary Key: discount_key (surrogate)
  Business Key: discount_identifier

  SR02: Coupon/Discount master data
  Derived from order discount applications
#}

WITH discount_applications AS (
    SELECT * FROM {{ ref('int_discount_applications') }}
),

-- Aggregate discount usage stats
discount_stats AS (
    SELECT
        discount_identifier,
        discount_code,
        discount_title,
        discount_type,

        -- Aggregation method (should be consistent per discount)
        MAX(allocation_method) AS allocation_method,
        MAX(target_selection) AS target_selection,
        MAX(target_type) AS primary_target_type,

        -- Value info (get most common)
        MAX(discount_percentage) AS discount_percentage,
        MAX(discount_amount) AS typical_discount_amount,
        MAX(is_percentage_discount) AS is_percentage_discount,

        -- Usage stats
        COUNT(DISTINCT shopify_order_id) AS order_count,
        COUNT(*) AS application_count,
        SUM(COALESCE(discount_amount, 0)) AS total_discount_given,

        -- Target breakdown
        SUM(CASE WHEN targets_line_items THEN 1 ELSE 0 END) AS line_item_applications,
        SUM(CASE WHEN targets_shipping THEN 1 ELSE 0 END) AS shipping_applications,

        -- First and last use
        MIN(_loaded_at) AS first_seen_at,
        MAX(_loaded_at) AS last_seen_at

    FROM discount_applications
    WHERE discount_identifier IS NOT NULL
    GROUP BY
        discount_identifier,
        discount_code,
        discount_title,
        discount_type
),

final AS (
    SELECT
        -- Surrogate key
        {{ dbt_utils.generate_surrogate_key(['discount_identifier']) }} AS discount_key,

        -- Business key
        discount_identifier,
        discount_code,
        discount_title,

        -- Type
        discount_type,
        CASE discount_type
            WHEN 'code' THEN 'Discount Code'
            WHEN 'automatic' THEN 'Automatic Discount'
            WHEN 'manual' THEN 'Manual Discount'
            ELSE 'Unknown'
        END AS discount_type_label,

        -- Discount mechanics
        allocation_method,
        target_selection,
        primary_target_type,

        -- Value
        is_percentage_discount,
        NOT is_percentage_discount AS is_fixed_amount,
        discount_percentage,
        typical_discount_amount,

        -- Usage stats
        order_count,
        application_count,
        total_discount_given,
        ROUND(total_discount_given / NULLIF(order_count, 0), 2) AS avg_discount_per_order,

        -- Target breakdown
        line_item_applications,
        shipping_applications,
        line_item_applications > 0 AND shipping_applications > 0 AS applies_to_multiple_targets,

        -- Lifecycle
        first_seen_at,
        last_seen_at,
        DATE(first_seen_at) AS first_used_date,
        DATE(last_seen_at) AS last_used_date,
        DATEDIFF('day', first_seen_at, last_seen_at) AS days_active,

        -- Activity status
        CASE
            WHEN DATEDIFF('day', last_seen_at, CURRENT_TIMESTAMP()) <= 30 THEN 'active'
            WHEN DATEDIFF('day', last_seen_at, CURRENT_TIMESTAMP()) <= 90 THEN 'inactive'
            ELSE 'dormant'
        END AS activity_status,

        -- Metadata
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM discount_stats
)

SELECT * FROM final
