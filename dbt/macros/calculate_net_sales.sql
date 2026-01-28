{% macro calculate_net_sales(current_total, shipping_amount, include_shipping=false) %}
  {#
    SR01: Calculate net sales amount

    Net sales definition:
    - If include_shipping=false: current_total - shipping (product sales only)
    - If include_shipping=true: current_total (total including shipping)

    Note: current_total (currentTotalPriceSet) already has refunds deducted by Shopify

    Usage:
      {{ calculate_net_sales('current_total_price', 'current_shipping_price') }} as net_product_sales
      {{ calculate_net_sales('current_total_price', 'current_shipping_price', true) }} as net_total_sales
  #}
  {% if include_shipping %}
    {{ current_total }}
  {% else %}
    {{ current_total }} - COALESCE({{ shipping_amount }}, 0)
  {% endif %}
{% endmacro %}


{% macro extract_money_amount(json_column, path='shopMoney.amount') %}
  {#
    Extract amount from Shopify MoneyBag JSON structure

    Usage:
      {{ extract_money_amount('raw_json:totalPriceSet') }}
  #}
  TRY_CAST({{ json_column }}:{{ path }}::STRING AS DECIMAL(18,2))
{% endmacro %}
