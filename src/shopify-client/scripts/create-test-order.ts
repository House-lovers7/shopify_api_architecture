/**
 * Admin API を使用してテスト注文を作成するスクリプト
 *
 * 開発ストアの注文制限を回避するため、GraphQL Admin API で直接注文を作成します。
 *
 * 実行方法:
 *   npx ts-node scripts/create-test-order.ts
 */

import { config } from "dotenv";
import path from "path";

// Load environment variables
config({ path: path.join(__dirname, "..", ".env") });

// ============================================
// GraphQL Mutations
// ============================================

const DRAFT_ORDER_CREATE_MUTATION = `
mutation DraftOrderCreate($input: DraftOrderInput!) {
  draftOrderCreate(input: $input) {
    draftOrder {
      id
      name
      totalPrice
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
    userErrors {
      field
      message
    }
  }
}
`;

const DRAFT_ORDER_COMPLETE_MUTATION = `
mutation DraftOrderComplete($id: ID!, $paymentPending: Boolean) {
  draftOrderComplete(id: $id, paymentPending: $paymentPending) {
    draftOrder {
      id
      order {
        id
        name
        createdAt
        totalPriceSet {
          shopMoney {
            amount
            currencyCode
          }
        }
      }
    }
    userErrors {
      field
      message
    }
  }
}
`;

// Query to get a product variant ID
const GET_PRODUCTS_QUERY = `
query GetProducts($first: Int!) {
  products(first: $first) {
    edges {
      node {
        id
        title
        variants(first: 1) {
          edges {
            node {
              id
              title
              price
            }
          }
        }
      }
    }
  }
}
`;

// ============================================
// API Client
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

  const json = (await response.json()) as { data?: T; errors?: unknown[] };

  if (json.errors) {
    console.error("GraphQL Errors:", JSON.stringify(json.errors, null, 2));
    throw new Error("GraphQL query failed");
  }

  return json.data as T;
}

// ============================================
// Main
// ============================================

async function main() {
  console.log("=".repeat(60));
  console.log("Admin API - テスト注文作成");
  console.log("=".repeat(60));
  console.log();

  try {
    // Step 1: Get a product variant
    console.log("1. 商品情報を取得中...");
    console.log("-".repeat(40));

    const productsData = await executeGraphQL<{
      products: {
        edges: Array<{
          node: {
            id: string;
            title: string;
            variants: {
              edges: Array<{
                node: { id: string; title: string; price: string };
              }>;
            };
          };
        }>;
      };
    }>(GET_PRODUCTS_QUERY, { first: 5 });

    const products = productsData.products.edges.map((e) => e.node);

    if (products.length === 0) {
      console.error("   ❌ 商品が見つかりません。先に商品を作成してください。");
      process.exit(1);
    }

    // Find the test subscription product or use the first one
    const testProduct =
      products.find((p) => p.title.includes("テスト定期")) || products[0];
    const variant = testProduct.variants.edges[0]?.node;

    if (!variant) {
      console.error("   ❌ 商品バリアントが見つかりません。");
      process.exit(1);
    }

    console.log(`   ✅ 商品: ${testProduct.title}`);
    console.log(`   ✅ バリアント: ${variant.id}`);
    console.log(`   ✅ 価格: ¥${variant.price}`);
    console.log();

    // Step 2: Create draft order
    console.log("2. 下書き注文を作成中...");
    console.log("-".repeat(40));

    const draftOrderInput = {
      input: {
        lineItems: [
          {
            variantId: variant.id,
            quantity: 1,
          },
        ],
        email: "test@example.com",
        note: "API経由で作成されたテスト注文",
        shippingAddress: {
          firstName: "テスト",
          lastName: "太郎",
          address1: "東京都渋谷区1-1-1",
          city: "渋谷区",
          province: "東京都",
          country: "Japan",
          zip: "150-0001",
        },
        billingAddress: {
          firstName: "テスト",
          lastName: "太郎",
          address1: "東京都渋谷区1-1-1",
          city: "渋谷区",
          province: "東京都",
          country: "Japan",
          zip: "150-0001",
        },
      },
    };

    const draftOrderResult = await executeGraphQL<{
      draftOrderCreate: {
        draftOrder: {
          id: string;
          name: string;
          totalPrice: string;
          lineItems: {
            edges: Array<{
              node: { id: string; title: string; quantity: number };
            }>;
          };
        } | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(DRAFT_ORDER_CREATE_MUTATION, draftOrderInput);

    if (draftOrderResult.draftOrderCreate.userErrors.length > 0) {
      console.error("   ❌ エラー:");
      for (const error of draftOrderResult.draftOrderCreate.userErrors) {
        const field = error.field ? error.field.join(".") : "unknown";
        console.error(`      ${field}: ${error.message}`);
      }
      process.exit(1);
    }

    const draftOrder = draftOrderResult.draftOrderCreate.draftOrder;
    if (!draftOrder) {
      console.error("   ❌ 下書き注文の作成に失敗しました。");
      process.exit(1);
    }

    console.log(`   ✅ 下書き注文ID: ${draftOrder.id}`);
    console.log(`   ✅ 注文名: ${draftOrder.name}`);
    console.log(`   ✅ 合計: ¥${draftOrder.totalPrice}`);
    console.log();

    // Step 3: Complete the draft order
    console.log("3. 注文を確定中...");
    console.log("-".repeat(40));

    const completeResult = await executeGraphQL<{
      draftOrderComplete: {
        draftOrder: {
          id: string;
          order: {
            id: string;
            name: string;
            createdAt: string;
            totalPriceSet: {
              shopMoney: { amount: string; currencyCode: string };
            };
          } | null;
        } | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(DRAFT_ORDER_COMPLETE_MUTATION, {
      id: draftOrder.id,
      paymentPending: true,  // 支払い保留で注文を作成
    });

    if (completeResult.draftOrderComplete.userErrors.length > 0) {
      console.error("   ❌ エラー:");
      for (const error of completeResult.draftOrderComplete.userErrors) {
        const field = error.field ? error.field.join(".") : "unknown";
        console.error(`      ${field}: ${error.message}`);
      }
      process.exit(1);
    }

    const order = completeResult.draftOrderComplete.draftOrder?.order;
    if (!order) {
      console.error("   ❌ 注文の確定に失敗しました。");
      process.exit(1);
    }

    console.log(`   ✅ 注文が作成されました！`);
    console.log(`   ✅ 注文ID: ${order.id}`);
    console.log(`   ✅ 注文番号: ${order.name}`);
    console.log(
      `   ✅ 合計: ¥${order.totalPriceSet.shopMoney.amount} ${order.totalPriceSet.shopMoney.currencyCode}`
    );
    console.log(`   ✅ 作成日時: ${order.createdAt}`);
    console.log();

    // Summary
    console.log("=".repeat(60));
    console.log("完了！");
    console.log("=".repeat(60));
    console.log();
    console.log("次のステップ:");
    console.log("  npm run test:api を実行して注文データを確認してください。");
    console.log();
    console.log("注意:");
    console.log(
      "  Admin APIで作成した注文には sellingPlanAllocation は含まれません。"
    );
    console.log(
      "  サブスクリプションデータをテストするには、ストアフロント経由で"
    );
    console.log("  定期購入オプション付きの注文を作成する必要があります。");
  } catch (error) {
    console.error("❌ エラー:", error);
    process.exit(1);
  }
}

main();
