# Shopify GraphQL API リファレンス

> **最終更新**: 2026年1月28日
> **API Version**: 2025-07

---

## 目次

1. [概要](#1-概要)
2. [認証](#2-認証)
3. [Orders Bulk Query](#3-orders-bulk-query)
4. [Selling Plan Groups Query](#4-selling-plan-groups-query)
5. [Subscription Contracts Query](#5-subscription-contracts-query)
6. [型定義](#6-型定義)
7. [エラーハンドリング](#7-エラーハンドリング)

---

## 1. 概要

### 1.1 エンドポイント

| 環境 | URL |
|------|-----|
| Production | `https://{shop}.myshopify.com/admin/api/2025-07/graphql.json` |

### 1.2 必要なアクセススコープ

| スコープ | 用途 | 必須 |
|---------|------|------|
| `read_orders` | 注文データ取得 | ✅ |
| `read_products` | 商品・バリアント取得 | ✅ |
| `read_customers` | 顧客データ取得 | ○ |
| `read_own_subscription_contracts` | サブスクリプション契約取得 | ○ |

### 1.3 レート制限

| 操作タイプ | 制限 |
|-----------|------|
| 通常クエリ | 1000ポイント/秒 |
| Bulk Operations | 同時実行1件 |

---

## 2. 認証

### 2.1 ヘッダー

```http
POST /admin/api/2025-07/graphql.json
Content-Type: application/json
X-Shopify-Access-Token: {ACCESS_TOKEN}
```

### 2.2 環境変数

```bash
SHOPIFY_SHOP_DOMAIN=your-store.myshopify.com
SHOPIFY_ACCESS_TOKEN=shpat_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
SHOPIFY_API_VERSION=2025-07
```

---

## 3. Orders Bulk Query

### 3.1 クエリ概要

注文データを一括取得するBulk Operations用クエリ。

**ファイル**: `src/shopify-client/src/bulk-operations/queries.ts`

### 3.2 取得フィールド

#### Order レベル

| フィールド | 型 | 説明 | SR |
|-----------|-----|------|-----|
| `id` | ID | GraphQL GID | - |
| `legacyResourceId` | String | 数値ID | - |
| `name` | String | 注文番号 (#1001) | - |
| `createdAt` | DateTime | 作成日時 | - |
| `updatedAt` | DateTime | 更新日時 | - |
| `cancelledAt` | DateTime | キャンセル日時 | SR04 |
| `cancelReason` | CancelReason | キャンセル理由 | SR04 |
| `displayFinancialStatus` | FinancialStatus | 支払いステータス | SR01 |
| `displayFulfillmentStatus` | FulfillmentStatus | 配送ステータス | SR07 |

#### 金額フィールド (MoneyBag)

| フィールド | 説明 | SR |
|-----------|------|-----|
| `totalPriceSet` | 合計金額（初期値） | SR01 |
| `currentTotalPriceSet` | 現在の合計金額 | SR01 |
| `currentSubtotalPriceSet` | 商品小計 | SR01 |
| `currentTotalDiscountsSet` | 割引合計 | SR02 |
| `currentTotalTaxSet` | 税合計 | SR01 |
| `currentShippingPriceSet` | 送料 | SR03 |

#### LineItem フィールド

| フィールド | 型 | 説明 |
|-----------|-----|------|
| `id` | ID | LineItem GID |
| `title` | String | 商品名 |
| `sku` | String | SKU |
| `quantity` | Int | 数量 |
| `originalTotalSet` | MoneyBag | 定価合計 |
| `discountedTotalSet` | MoneyBag | 割引後合計 |
| `sellingPlanAllocation` | Object | 定期購入情報 |
| `variant` | Object | バリアント情報 |

#### SellingPlanAllocation フィールド

| フィールド | 型 | 説明 |
|-----------|-----|------|
| `sellingPlan.id` | ID | 定期プランID |
| `sellingPlan.name` | String | プラン名 |
| `sellingPlan.billingPolicy.interval` | Enum | DAY/WEEK/MONTH/YEAR |
| `sellingPlan.billingPolicy.intervalCount` | Int | 間隔数 |
| `sellingPlan.billingPolicy.minCycles` | Int | 最低継続回数 |
| `sellingPlan.billingPolicy.maxCycles` | Int | 最大継続回数 |
| `checkoutChargeAmount` | MoneyV2 | 請求金額 |
| `priceAdjustments[].position` | Int | **初回/継続判定に使用** |

### 3.3 クエリ例

```graphql
{
  orders(query: "created_at:>=2026-01-01") {
    edges {
      node {
        id
        name
        lineItems(first: 100) {
          edges {
            node {
              id
              title
              sellingPlanAllocation {
                sellingPlan { id name }
                priceAdjustments {
                  position  # 1=初回, 2+=継続
                }
              }
            }
          }
        }
      }
    }
  }
}
```

---

## 4. Selling Plan Groups Query

### 4.1 概要

定期購入プランのマスタデータを取得。

> **注意**: Bulk Operations非対応。通常のGraphQLクエリを使用。

### 4.2 クエリ

```graphql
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
        sellingPlans(first: 10) {
          edges {
            node {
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
              pricingPolicies {
                ... on SellingPlanFixedPricingPolicy {
                  adjustmentType
                  adjustmentValue {
                    ... on SellingPlanPricingPolicyPercentageValue { percentage }
                    ... on MoneyV2 { amount currencyCode }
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
```

---

## 5. Subscription Contracts Query

### 5.1 概要

顧客との定期購入契約情報を取得。

> **注意**: Bulk Operations非対応。`read_own_subscription_contracts` スコープが必要。

### 5.2 クエリ

```graphql
query SubscriptionContracts($first: Int!, $after: String) {
  subscriptionContracts(first: $first, after: $after) {
    edges {
      node {
        id
        status              # ACTIVE | PAUSED | CANCELLED | EXPIRED
        createdAt
        nextBillingDate
        customer { id email }
        billingPolicy {
          interval
          intervalCount
        }
        lines(first: 10) {
          edges {
            node {
              productId
              variantId
              quantity
              currentPrice { amount currencyCode }
              sellingPlanId
              sellingPlanName
            }
          }
        }
        billingAttempts(first: 20) {
          edges {
            node {
              id
              createdAt
              completedAt
              order { id name }
            }
          }
        }
      }
    }
  }
}
```

---

## 6. 型定義

### 6.1 ファイル構成

```
src/shopify-client/src/types/
└── order.ts           # 全型定義
```

### 6.2 主要な型

#### MoneyV2

```typescript
interface MoneyV2 {
  amount: string;        // "1000.00"
  currencyCode: string;  // "JPY"
}
```

#### SellingPlanAllocation

```typescript
interface SellingPlanAllocation {
  sellingPlan: {
    id: string;
    name: string;
    billingPolicy?: {
      interval: "DAY" | "WEEK" | "MONTH" | "YEAR";
      intervalCount: number;
      minCycles?: number;
      maxCycles?: number;
    };
  };
  checkoutChargeAmount?: MoneyV2;
  priceAdjustments?: SellingPlanPriceAdjustment[];
}
```

#### SellingPlanPriceAdjustment

```typescript
interface SellingPlanPriceAdjustment {
  position: number;  // 1=初回, 2+=継続
  adjustmentValue: MoneyV2 | { percentage: number };
}
```

### 6.3 Enum型

#### FinancialStatus

| 値 | 説明 |
|----|------|
| `AUTHORIZED` | 承認済み |
| `PAID` | 支払い済み |
| `PARTIALLY_PAID` | 一部支払い |
| `PENDING` | 保留中 |
| `REFUNDED` | 返金済み |
| `PARTIALLY_REFUNDED` | 一部返金 |
| `VOIDED` | 無効 |

#### FulfillmentStatus

| 値 | 説明 |
|----|------|
| `FULFILLED` | 配送完了 |
| `UNFULFILLED` | 未配送 |
| `PARTIALLY_FULFILLED` | 一部配送 |
| `IN_PROGRESS` | 処理中 |

#### CancelReason

| 値 | 説明 |
|----|------|
| `CUSTOMER` | 顧客都合 |
| `FRAUD` | 不正 |
| `INVENTORY` | 在庫切れ |
| `DECLINED` | 決済失敗 |
| `OTHER` | その他 |

---

## 7. エラーハンドリング

### 7.1 一般的なエラー

| エラーコード | 説明 | 対処 |
|-------------|------|------|
| `ACCESS_DENIED` | 権限不足 | スコープ確認 |
| `THROTTLED` | レート制限 | リトライ（指数バックオフ） |
| `INTERNAL_SERVER_ERROR` | サーバーエラー | リトライ |

### 7.2 Bulk Operations エラー

| ステータス | 説明 |
|-----------|------|
| `CREATED` | 作成済み |
| `RUNNING` | 実行中 |
| `COMPLETED` | 完了 |
| `FAILED` | 失敗 |
| `CANCELED` | キャンセル |

### 7.3 リトライ設定

```typescript
const RETRY_CONFIG = {
  retries: 3,
  minTimeout: 1000,
  maxTimeout: 10000,
  factor: 2,
};
```

---

## 参考リンク

| ドキュメント | URL |
|-------------|-----|
| Shopify Admin GraphQL API | https://shopify.dev/docs/api/admin-graphql |
| SellingPlanAllocation | https://shopify.dev/docs/api/admin-graphql/latest/objects/SellingPlanAllocation |
| Bulk Operations | https://shopify.dev/docs/api/admin-graphql/latest/mutations/bulkOperationRunQuery |
| Subscription Contracts | https://shopify.dev/docs/api/admin-graphql/latest/objects/SubscriptionContract |

---

**文書終わり**
