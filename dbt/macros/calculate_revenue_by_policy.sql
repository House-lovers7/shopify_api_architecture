{% macro calculate_revenue_by_policy(
    product_sales_tax_incl,
    product_sales_tax_excl,
    shipping_revenue,
    discount_amount,
    refund_product,
    refund_shipping,
    tax_handling,
    shipping_handling,
    discount_handling,
    refund_handling
) %}
  {#
    Revenue Governance Macro: Calculate revenue based on policy elements

    Policy Elements:
    - tax_handling: 'include' (税込) / 'exclude' (税抜)
    - shipping_handling: 'include' (送料込) / 'exclude' (送料除外)
    - discount_handling: 'deduct' (控除) / 'separate' (別管理)
    - refund_handling: 'exclude' (除外) / 'include' (含む)

    Calculation Logic:
    1. Base: product_sales (tax_incl or tax_excl)
    2. + shipping (if include)
    3. - discount (if deduct, already reflected in product_sales)
    4. - refund (if exclude)

    Note: Shopify's current_subtotal already has discounts deducted,
    so discount_handling='separate' means we add back the discount amount
  #}

  (
    -- Base product sales (tax handling)
    CASE
      WHEN {{ tax_handling }} = 'include' THEN {{ product_sales_tax_incl }}
      ELSE {{ product_sales_tax_excl }}
    END

    -- Add shipping if included
    + CASE
        WHEN {{ shipping_handling }} = 'include' THEN COALESCE({{ shipping_revenue }}, 0)
        ELSE 0
      END

    -- Discount handling (separate = add back discount to show gross)
    + CASE
        WHEN {{ discount_handling }} = 'separate' THEN COALESCE({{ discount_amount }}, 0)
        ELSE 0
      END

    -- Refund handling (exclude = subtract refund)
    - CASE
        WHEN {{ refund_handling }} = 'exclude' THEN COALESCE({{ refund_product }}, 0)
        ELSE 0
      END

    -- Shipping refund handling
    - CASE
        WHEN {{ refund_handling }} = 'exclude' AND {{ shipping_handling }} = 'include'
          THEN COALESCE({{ refund_shipping }}, 0)
        ELSE 0
      END
  )

{% endmacro %}
