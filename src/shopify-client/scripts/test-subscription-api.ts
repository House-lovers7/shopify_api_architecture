/**
 * Shopify Subscription API Test Script
 *
 * このスクリプトは以下を検証します:
 * 1. API接続確認
 * 2. sellingPlanAllocation の拡張フィールド取得
 * 3. 初回/継続判定ロジックの実データ検証
 *
 * 実行方法:
 *   npx ts-node scripts/test-subscription-api.ts
 *
 * 前提条件:
 *   - .env ファイルに認証情報を設定済み
 *   - 開発ストアに定期購入商品と注文が存在
 */

import { config } from "dotenv";
import path from "path";

// Load environment variables
config({ path: path.join(__dirname, "..", ".env") });

// ============================================
// Types
// ============================================

interface MoneyV2 {
  amount: string;
  currencyCode: string;
}

interface PriceAdjustment {
  position: number;
  adjustmentValue: { percentage?: number } | MoneyV2;
}

interface SellingPlanAllocation {
  sellingPlan: {
    id: string;
    name: string;
    billingPolicy?: {
      interval: string;
      intervalCount: number;
      minCycles?: number;
      maxCycles?: number;
    };
  };
  checkoutChargeAmount?: MoneyV2;
  priceAdjustments?: PriceAdjustment[];
}

interface LineItem {
  id: string;
  title: string;
  quantity: number;
  sellingPlanAllocation: SellingPlanAllocation | null;
}

interface Order {
  id: string;
  name: string;
  createdAt: string;
  lineItems: {
    edges: Array<{ node: LineItem }>;
  };
}

// ============================================
// GraphQL Query (matching queries.ts)
// ============================================

// Simple query first to verify API connection
const TEST_ORDERS_SIMPLE_QUERY = `
query TestOrdersSimple($first: Int!) {
  orders(first: $first, sortKey: CREATED_AT, reverse: true) {
    edges {
      node {
        id
        name
        createdAt
        totalPriceSet {
          shopMoney {
            amount
            currencyCode
          }
        }
        lineItems(first: 10) {
          edges {
            node {
              id
              title
              quantity
            }
          }
        }
      }
    }
  }
}
`;

// Full query with sellingPlanAllocation (may not work on all store types)
const TEST_ORDERS_QUERY = `
query TestOrders($first: Int!) {
  orders(first: $first, sortKey: CREATED_AT, reverse: true) {
    edges {
      node {
        id
        name
        createdAt
        lineItems(first: 10) {
          edges {
            node {
              id
              title
              quantity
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
                checkoutChargeAmount {
                  amount
                  currencyCode
                }
                priceAdjustments {
                  position
                  adjustmentValue {
                    ... on SellingPlanPricingPolicyPercentageValue {
                      percentage
                    }
                    ... on MoneyV2 {
                      amount
                      currencyCode
                    }
                  }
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

// ============================================
// API Client (simplified for testing)
// ============================================

async function executeGraphQL<T>(
  query: string,
  variables: Record<string, unknown>
): Promise<T> {
  const shopDomain = process.env.SHOPIFY_SHOP_DOMAIN;
  const accessToken = process.env.SHOPIFY_ACCESS_TOKEN;
  const apiVersion = process.env.SHOPIFY_API_VERSION || "2025-07";

  if (!shopDomain || !accessToken) {
    throw new Error(
      "Missing SHOPIFY_SHOP_DOMAIN or SHOPIFY_ACCESS_TOKEN in .env"
    );
  }

  const url = `https://${shopDomain}/admin/api/${apiVersion}/graphql.json`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": accessToken,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }

  const json = await response.json() as { data?: T; errors?: unknown[] };

  if (json.errors) {
    console.error("GraphQL Errors:", JSON.stringify(json.errors, null, 2));
    throw new Error("GraphQL query failed");
  }

  return json.data as T;
}

// ============================================
// Purchase Type Logic (matching dbt models)
// ============================================

function determinePurchaseType(
  lineItem: LineItem
): "one_time" | "subscription_first" | "subscription_recurring" {
  const allocation = lineItem.sellingPlanAllocation;

  if (!allocation) {
    return "one_time";
  }

  const priceAdjustments = allocation.priceAdjustments || [];
  const positions = priceAdjustments
    .map((adj) => adj.position)
    .filter((p) => p !== undefined && p !== null);

  const minPosition = positions.length > 0 ? Math.min(...positions) : null;

  if (minPosition === 1) {
    return "subscription_first";
  }

  return "subscription_recurring";
}

// ============================================
// Main Test
// ============================================

async function main() {
  console.log("=".repeat(60));
  console.log("Shopify Subscription API Test");
  console.log("=".repeat(60));
  console.log();

  // Check environment
  console.log("1. Environment Check");
  console.log("-".repeat(40));
  const shopDomain = process.env.SHOPIFY_SHOP_DOMAIN;
  const accessToken = process.env.SHOPIFY_ACCESS_TOKEN;

  if (!shopDomain) {
    console.error("   ❌ SHOPIFY_SHOP_DOMAIN not set");
    process.exit(1);
  }
  console.log(`   ✅ Shop Domain: ${shopDomain}`);

  if (!accessToken) {
    console.error("   ❌ SHOPIFY_ACCESS_TOKEN not set");
    process.exit(1);
  }
  console.log(`   ✅ Access Token: ${accessToken.substring(0, 10)}...`);
  console.log();

  // Fetch orders - try simple query first
  console.log("2. Fetching Recent Orders (Simple Query)");
  console.log("-".repeat(40));

  try {
    // First try simple query to verify API works
    const simpleData = await executeGraphQL<{
      orders: { edges: Array<{ node: { id: string; name: string; createdAt: string; totalPriceSet: { shopMoney: { amount: string; currencyCode: string } }; lineItems: { edges: Array<{ node: { id: string; title: string; quantity: number } }> } } }> };
    }>(TEST_ORDERS_SIMPLE_QUERY, { first: 10 });

    const simpleOrders = simpleData.orders.edges.map((e) => e.node);
    console.log(`   ✅ API Connection Successful!`);
    console.log(`   ✅ Fetched ${simpleOrders.length} orders`);

    if (simpleOrders.length > 0) {
      console.log(`\n   Sample Orders:`);
      for (const order of simpleOrders.slice(0, 3)) {
        console.log(`     - ${order.name}: ¥${order.totalPriceSet.shopMoney.amount}`);
      }
    } else {
      console.log(`\n   ⚠️  No orders found. Create test orders first.`);
    }
    console.log();

    // Try full query with sellingPlanAllocation
    console.log("3. Testing sellingPlanAllocation Field");
    console.log("-".repeat(40));

    let data: { orders: { edges: Array<{ node: Order }> } };

    try {
      data = await executeGraphQL<{
        orders: { edges: Array<{ node: Order }> };
      }>(TEST_ORDERS_QUERY, { first: 10 });
      console.log(`   ✅ sellingPlanAllocation field is supported!`);
    } catch {
      console.log(`   ⚠️  sellingPlanAllocation field not available on this store type.`);
      console.log(`      This is expected for development stores without subscription apps.`);
      console.log(`      To test subscription logic:`);
      console.log(`      1. Install a subscription app (e.g., Shopify Subscriptions)`);
      console.log(`      2. Create a product with a selling plan`);
      console.log(`      3. Create a test order with that product`);

      // Use simple data as fallback
      data = {
        orders: {
          edges: simpleOrders.map(o => ({
            node: {
              ...o,
              lineItems: {
                edges: o.lineItems.edges.map(li => ({
                  node: {
                    ...li.node,
                    sellingPlanAllocation: null
                  }
                }))
              }
            } as Order
          }))
        }
      };
    }

    const orders = data.orders.edges.map((e) => e.node);
    console.log();

    // Analyze line items
    console.log("4. Subscription Analysis");
    console.log("-".repeat(40));

    let totalLineItems = 0;
    let subscriptionItems = 0;
    let subscriptionFirstItems = 0;
    let subscriptionRecurringItems = 0;
    let oneTimeItems = 0;

    for (const order of orders) {
      console.log(`\n   Order: ${order.name} (${order.createdAt})`);

      for (const edge of order.lineItems.edges) {
        const lineItem = edge.node;
        totalLineItems++;

        const purchaseType = determinePurchaseType(lineItem);
        const allocation = lineItem.sellingPlanAllocation;

        if (purchaseType === "one_time") {
          oneTimeItems++;
          console.log(`     - ${lineItem.title}: one_time`);
        } else {
          subscriptionItems++;
          if (purchaseType === "subscription_first") {
            subscriptionFirstItems++;
          } else {
            subscriptionRecurringItems++;
          }

          const planName = allocation?.sellingPlan?.name || "Unknown";
          const interval = allocation?.sellingPlan?.billingPolicy?.interval;
          const intervalCount =
            allocation?.sellingPlan?.billingPolicy?.intervalCount;
          const positions = allocation?.priceAdjustments?.map((a) => a.position);

          console.log(`     - ${lineItem.title}: ${purchaseType}`);
          console.log(`       Plan: ${planName}`);
          if (interval) {
            console.log(`       Frequency: ${intervalCount} ${interval}`);
          }
          console.log(`       Positions: ${JSON.stringify(positions)}`);
        }
      }
    }

    // Summary
    console.log();
    console.log("5. Summary");
    console.log("-".repeat(40));
    console.log(`   Total Line Items:        ${totalLineItems}`);
    console.log(`   One-time Purchases:      ${oneTimeItems}`);
    console.log(`   Subscription Items:      ${subscriptionItems}`);
    console.log(`     - First Purchases:     ${subscriptionFirstItems}`);
    console.log(`     - Recurring:           ${subscriptionRecurringItems}`);
    console.log();

    if (subscriptionItems === 0) {
      console.log("   ⚠️  No subscription items found.");
      console.log("      To test subscription logic:");
      console.log("      1. Install 'Shopify Subscriptions' app in your store");
      console.log("      2. Add a selling plan to a product");
      console.log("      3. Create a test order with that product");
    } else {
      console.log("   ✅ Subscription data successfully retrieved!");
    }

    console.log();
    console.log("=".repeat(60));
    console.log("Test Complete");
    console.log("=".repeat(60));
  } catch (error) {
    console.error("   ❌ API Error:", error);
    process.exit(1);
  }
}

main();
