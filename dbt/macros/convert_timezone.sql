{% macro convert_timezone(column, from_tz=none, to_tz=none) %}
  {#
    Convert timestamp from one timezone to another
    Defaults to UTC -> JST conversion

    Usage:
      {{ convert_timezone('created_at') }}
      {{ convert_timezone('created_at', 'UTC', 'Asia/Tokyo') }}
  #}
  {% set source_tz = from_tz or var('source_timezone', 'UTC') %}
  {% set target_tz = to_tz or var('target_timezone', 'Asia/Tokyo') %}

  CONVERT_TIMEZONE('{{ source_tz }}', '{{ target_tz }}', {{ column }})
{% endmacro %}
