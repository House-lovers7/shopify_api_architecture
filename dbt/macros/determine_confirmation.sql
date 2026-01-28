{% macro determine_confirmation(financial_status, fulfillment_status, cancelled_at, created_at) %}
  {#
    SR07: Determine if an order is "confirmed" based on business rules

    Confirmation criteria:
    1. Order is not cancelled
    2. Financial status indicates payment received
    3. Fulfillment has started
    4. Sufficient time has passed (default: 7 days)

    Returns: BOOLEAN

    Usage:
      {{ determine_confirmation(
          'display_financial_status',
          'display_fulfillment_status',
          'cancelled_at',
          'created_at'
      ) }} as is_confirmed
  #}
  {% set confirmation_days = var('confirmation_days', 7) %}

  CASE
    -- Not confirmed if cancelled
    WHEN {{ cancelled_at }} IS NOT NULL THEN FALSE

    -- Not confirmed if payment not received
    WHEN {{ financial_status }} NOT IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED') THEN FALSE

    -- Not confirmed if not yet fulfilled
    WHEN {{ fulfillment_status }} NOT IN ('FULFILLED', 'PARTIAL', 'PARTIALLY_FULFILLED') THEN FALSE

    -- Not confirmed if too recent (within confirmation window)
    WHEN DATEDIFF(day, {{ created_at }}, CURRENT_TIMESTAMP()) < {{ confirmation_days }} THEN FALSE

    -- Otherwise confirmed
    ELSE TRUE
  END
{% endmacro %}
