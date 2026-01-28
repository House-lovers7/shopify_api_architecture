/**
 * GraphQL queries for Bulk Operations
 * Optimized for Bronze layer data ingestion
 */

/**
 * Orders bulk query - includes all fields needed for SR01-SR09
 * Note: Bulk Operations return JSONL with flattened structure
 */
export const ORDERS_BULK_QUERY = `
{
  orders(query: "created_at:>=%START_DATE%") {
    edges {
      node {
        id
        legacyResourceId
        name
        createdAt
        updatedAt
        cancelledAt
        cancelReason
        displayFinancialStatus
        displayFulfillmentStatus

        # SR01: Sales amounts
        totalPriceSet { shopMoney { amount currencyCode } }
        currentTotalPriceSet { shopMoney { amount currencyCode } }
        currentSubtotalPriceSet { shopMoney { amount currencyCode } }
        currentTotalDiscountsSet { shopMoney { amount currencyCode } }
        currentTotalTaxSet { shopMoney { amount currencyCode } }

        # SR03: Shipping
        currentShippingPriceSet { shopMoney { amount currencyCode } }
        totalShippingPriceSet { shopMoney { amount currencyCode } }
        shippingLines(first: 10) {
          edges {
            node {
              title
              originalPriceSet { shopMoney { amount } }
              discountedPriceSet { shopMoney { amount } }
              taxLines {
                title
                rate
                priceSet { shopMoney { amount } }
              }
            }
          }
        }

        # SR02: Discounts
        discountCode
        discountCodes
        discountApplications(first: 20) {
          edges {
            node {
              allocationMethod
              targetSelection
              targetType
              value {
                ... on MoneyV2 { amount currencyCode }
                ... on PricingPercentageValue { percentage }
              }
              ... on DiscountCodeApplication { code }
              ... on ManualDiscountApplication { title }
              ... on AutomaticDiscountApplication { title }
            }
          }
        }

        # Line items (SR02, SR06)
        lineItems(first: 100) {
          edges {
            node {
              id
              title
              sku
              quantity
              originalTotalSet { shopMoney { amount currencyCode } }
              discountedTotalSet { shopMoney { amount currencyCode } }
              discountAllocations {
                allocatedAmountSet { shopMoney { amount currencyCode } }
              }
              sellingPlanAllocation {
                sellingPlan {
                  id
                  name
                  billingPolicy {
                    ... on SellingPlanRecurringBillingPolicy {
                      interval
                      intervalCount
                      minCycles
                      maxCycles
                    }
                  }
                }
                checkoutChargeAmount { amount currencyCode }
                priceAdjustments {
                  position
                  adjustmentValue {
                    ... on SellingPlanPricingPolicyPercentageValue { percentage }
                    ... on MoneyV2 { amount currencyCode }
                  }
                }
              }
              variant {
                id
                sku
                barcode
                product { id vendor productType }
              }
            }
          }
        }

        # SR05: Refunds
        refunds {
          id
          createdAt
          note
          totalRefundedSet { shopMoney { amount currencyCode } }
          refundLineItems(first: 100) {
            edges {
              node {
                lineItem { id }
                quantity
                subtotalSet { shopMoney { amount currencyCode } }
                restockType
              }
            }
          }
          refundShippingLines(first: 10) {
            edges {
              node {
                subtotalAmountSet { shopMoney { amount currencyCode } }
              }
            }
          }
        }

        # Transactions (SR03: payment fees)
        paymentGatewayNames
        transactions(first: 20) {
          id
          kind
          status
          amountSet { shopMoney { amount currencyCode } }
          fees {
            amount { amount currencyCode }
            type
          }
          gateway
        }

        # SR09: Customer for exclusion segments
        customer {
          id
          email
          emailMarketingConsent { marketingState }
          smsMarketingConsent { marketingState }
          tags
        }
      }
    }
  }
}
`;

/**
 * Products bulk query - for SR08 brand/product master
 */
export const PRODUCTS_BULK_QUERY = `
{
  products {
    edges {
      node {
        id
        legacyResourceId
        title
        handle
        vendor
        productType
        status
        tags
        createdAt
        updatedAt

        variants(first: 100) {
          edges {
            node {
              id
              legacyResourceId
              title
              sku
              barcode
              price
              compareAtPrice
              inventoryQuantity
              weight
              weightUnit
            }
          }
        }

        metafields(first: 50) {
          edges {
            node {
              namespace
              key
              value
              type
            }
          }
        }
      }
    }
  }
}
`;

/**
 * Customers bulk query - for SR09 exclusion segments
 */
export const CUSTOMERS_BULK_QUERY = `
{
  customers {
    edges {
      node {
        id
        legacyResourceId
        email
        firstName
        lastName
        phone
        createdAt
        updatedAt
        state
        tags

        emailMarketingConsent {
          marketingState
          marketingOptInLevel
          consentUpdatedAt
        }

        smsMarketingConsent {
          marketingState
          marketingOptInLevel
          consentUpdatedAt
        }

        ordersCount
        totalSpent

        metafields(first: 20) {
          edges {
            node {
              namespace
              key
              value
              type
            }
          }
        }
      }
    }
  }
}
`;

export function buildOrdersQuery(startDate: string): string {
  return ORDERS_BULK_QUERY.replace("%START_DATE%", startDate);
}

/**
 * Selling Plan Groups query - for subscription plan details
 * Note: NOT supported by Bulk Operations, use regular GraphQL
 */
export const SELLING_PLAN_GROUPS_QUERY = `
query SellingPlanGroups($first: Int!, $after: String) {
  sellingPlanGroups(first: $first, after: $after) {
    pageInfo {
      hasNextPage
      endCursor
    }
    edges {
      node {
        id
        name
        merchantCode
        summary
        sellingPlans(first: 10) {
          edges {
            node {
              id
              name
              description
              billingPolicy {
                ... on SellingPlanRecurringBillingPolicy {
                  interval
                  intervalCount
                  minCycles
                  maxCycles
                  anchors {
                    day
                    month
                    type
                  }
                }
              }
              deliveryPolicy {
                ... on SellingPlanRecurringDeliveryPolicy {
                  interval
                  intervalCount
                }
              }
              pricingPolicies {
                ... on SellingPlanFixedPricingPolicy {
                  adjustmentType
                  adjustmentValue {
                    ... on SellingPlanPricingPolicyPercentageValue { percentage }
                    ... on MoneyV2 { amount currencyCode }
                  }
                }
                ... on SellingPlanRecurringPricingPolicy {
                  adjustmentType
                  adjustmentValue {
                    ... on SellingPlanPricingPolicyPercentageValue { percentage }
                    ... on MoneyV2 { amount currencyCode }
                  }
                  afterCycle
                }
              }
            }
          }
        }
      }
    }
  }
}
`;

/**
 * Subscription Contracts query - for active subscriptions
 * Note: NOT supported by Bulk Operations, use regular GraphQL
 * Requires access scope: read_own_subscription_contracts
 */
export const SUBSCRIPTION_CONTRACTS_QUERY = `
query SubscriptionContracts($first: Int!, $after: String) {
  subscriptionContracts(first: $first, after: $after) {
    pageInfo {
      hasNextPage
      endCursor
    }
    edges {
      node {
        id
        status
        createdAt
        updatedAt
        nextBillingDate
        currencyCode
        customer {
          id
          email
        }
        billingPolicy {
          interval
          intervalCount
          minCycles
          maxCycles
        }
        deliveryPolicy {
          interval
          intervalCount
        }
        lines(first: 10) {
          edges {
            node {
              id
              productId
              variantId
              quantity
              currentPrice { amount currencyCode }
              sellingPlanId
              sellingPlanName
            }
          }
        }
        orders(first: 10) {
          edges {
            node {
              id
              createdAt
            }
          }
        }
        billingAttempts(first: 20) {
          edges {
            node {
              id
              createdAt
              completedAt
              ready
              errorMessage
              order { id name }
            }
          }
        }
      }
    }
  }
}
`;
