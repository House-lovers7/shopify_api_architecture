# 定期購入データ取得仕様書

> 最終更新: 2026-01-27
> 対象: Silver層 定期購入（Subscription）データ

## 目的

このドキュメントは、Shopify定期購入データの取得元API、データフロー、および計算ロジックを明文化し、再現性を担保することを目的とする。

---

## 1. データソース概要

### 1.1 使用API一覧

| API | エンドポイント | 用途 | Bulk Operations対応 |
|-----|---------------|------|---------------------|
| Orders API | `orders.lineItems.sellingPlanAllocation` | 注文時点の定期購入情報 | ✅ 対応 |
| Selling Plan Groups API | `sellingPlanGroups` | 定期購入プランマスタ | ❌ 非対応 |
| Subscription Contracts API | `subscriptionContracts` | 顧客との定期契約情報 | ❌ 非対応 |

### 1.2 必要なAccess Scopes

```
read_orders                      # 注文・返金情報
read_products                    # 商品・販売プラン情報
read_own_subscription_contracts  # 定期購入契約（オプション）
```

---

## 2. データ取得フロー

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Shopify GraphQL Admin API                        │
│  ┌────────────────┐  ┌───────────────────┐  ┌───────────────────┐  │
│  │ orders         │  │ sellingPlanGroups │  │subscriptionContracts│ │
│  │ (Bulk Ops)     │  │ (Regular API)     │  │ (Regular API)      │ │
│  └───────┬────────┘  └─────────┬─────────┘  └──────────┬─────────┘ │
└──────────┼──────────────────────┼──────────────────────┼───────────┘
           │                      │                      │
           ▼                      ▼                      ▼
┌──────────────────┐   ┌──────────────────┐   ┌──────────────────────┐
│  Bronze Layer    │   │  Bronze Layer    │   │  Bronze Layer        │
│  bronze_orders   │   │  bronze_selling  │   │  bronze_subscription │
│                  │   │  _plan_groups    │   │  _contracts          │
└────────┬─────────┘   └──────────────────┘   └──────────────────────┘
         │
         ▼
┌──────────────────┐
│  Staging Layer   │
│  stg_shopify_    │
│  line_items      │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ Intermediate     │
│ int_line_items_  │
│ enriched         │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐     ┌──────────────────┐
│  Silver Layer    │     │  Silver Layer    │
│ silver_fact_     │◄────┤ silver_fact_     │
│ orders           │     │ line_items       │
└──────────────────┘     └──────────────────┘
```

---

## 3. GraphQL クエリ詳細

### 3.1 Orders Bulk Query（lineItems.sellingPlanAllocation）

**ファイル**: `src/shopify-client/src/bulk-operations/queries.ts`

```graphql
lineItems(first: 100) {
  edges {
    node {
      id
      sellingPlanAllocation {
        # 販売プラン基本情報
        sellingPlan {
          id                    # gid://shopify/SellingPlan/xxx
          name                  # "毎月お届けコース" など
          billingPolicy {
            ... on SellingPlanRecurringBillingPolicy {
              interval          # DAY | WEEK | MONTH | YEAR
              intervalCount     # 1, 2, 3... (例: 1 MONTH = 月1回)
              minCycles         # 最低継続回数
              maxCycles         # 最大継続回数
            }
          }
        }
        # 今回の請求額
        checkoutChargeAmount {
          amount
          currencyCode
        }
        # 価格調整（初回/継続判定の核心）
        priceAdjustments {
          position              # ★重要: 1=初回, 2以降=継続
          adjustmentValue {
            ... on SellingPlanPricingPolicyPercentageValue {
              percentage        # 割引率 (例: 10.0 = 10%OFF)
            }
            ... on MoneyV2 {
              amount            # 固定割引額
              currencyCode
            }
          }
        }
      }
    }
  }
}
```

### 3.2 フィールド説明

| フィールド | パス | 型 | 説明 |
|-----------|------|-----|------|
| `selling_plan_id` | `sellingPlan.id` | String | 販売プランのGID |
| `selling_plan_name` | `sellingPlan.name` | String | プラン表示名 |
| `interval` | `billingPolicy.interval` | Enum | 課金間隔単位 |
| `intervalCount` | `billingPolicy.intervalCount` | Int | 課金間隔数 |
| `minCycles` | `billingPolicy.minCycles` | Int? | 最低継続回数 |
| `maxCycles` | `billingPolicy.maxCycles` | Int? | 最大継続回数 |
| `checkoutChargeAmount` | `checkoutChargeAmount.amount` | Decimal | 今回の請求額 |
| `priceAdjustments.position` | `priceAdjustments[].position` | Int | 購入回数インデックス |

---

## 4. 計算ロジック詳細

### 4.1 購入タイプ判定（purchase_type）

**実装ファイル**: `dbt/models/intermediate/int_line_items_enriched.sql`

```sql
CASE
    WHEN selling_plan_id IS NULL THEN 'one_time'
    WHEN price_adjustment_position = 1 THEN 'subscription_first'
    ELSE 'subscription_recurring'
END AS purchase_type
```

#### 判定ロジックの根拠

| 条件 | 結果 | 理由 |
|------|------|------|
| `selling_plan_id IS NULL` | `one_time` | 定期購入プランが紐づいていない = 通常購入 |
| `price_adjustment_position = 1` | `subscription_first` | position=1 は定期購入の最初の購入を示す |
| `それ以外` | `subscription_recurring` | position>1 または position IS NULL (調整なし) = 継続購入 |

#### Shopify側の仕様

Shopifyの `priceAdjustments` 配列は以下のルールで動作する:

1. **初回購入時**: `position: 1` のエントリが含まれる（初回割引がある場合）
2. **2回目以降**: `position: 2` 以降のエントリ、または調整がない場合は配列が空

このため、`position = 1` を初回購入の判定条件として使用できる。

### 4.2 請求頻度（billing_frequency）

```sql
CASE
    WHEN selling_plan_interval IS NOT NULL THEN
        selling_plan_interval_count::STRING || ' ' || selling_plan_interval
    ELSE NULL
END AS billing_frequency
```

| 例 | 意味 |
|----|------|
| `1 MONTH` | 月1回 |
| `2 WEEK` | 2週間ごと |
| `3 MONTH` | 3ヶ月ごと |

### 4.3 注文タイプ分類（order_subscription_type）

**実装ファイル**: `dbt/models/silver/silver_fact_orders.sql`

```sql
CASE
    WHEN subscription_first_count > 0
         AND subscription_recurring_count = 0
         AND one_time_count = 0
        THEN 'subscription_first_only'     -- 初回のみ
    WHEN subscription_recurring_count > 0
         AND subscription_first_count = 0
         AND one_time_count = 0
        THEN 'subscription_recurring_only' -- 継続のみ
    WHEN one_time_count > 0
         AND subscription_line_count = 0
        THEN 'one_time_only'               -- 通常購入のみ
    WHEN subscription_line_count > 0
         AND one_time_count > 0
        THEN 'mixed'                       -- 混合（定期+通常）
    ELSE 'one_time_only'
END AS order_subscription_type
```

---

## 5. dbtモデル依存関係

```
bronze_shopify_orders
        │
        ▼
stg_shopify_orders ──────────────┐
        │                        │
        ▼                        │
stg_shopify_line_items           │
        │                        │
        ▼                        │
int_orders_enriched ◄────────────┘
        │
        ▼
int_line_items_enriched
        │
        ├───────────────────────┐
        ▼                       ▼
silver_fact_line_items    silver_fact_orders
```

---

## 6. カラムマッピング

### 6.1 stg_shopify_line_items

| カラム名 | ソース | 変換 |
|---------|--------|------|
| `line_item_gid` | `lineItems.edges[].node.id` | そのまま |
| `selling_plan_id` | `sellingPlanAllocation.sellingPlan.id` | そのまま |
| `selling_plan_name` | `sellingPlanAllocation.sellingPlan.name` | そのまま |
| `selling_plan_interval` | `sellingPlanAllocation.sellingPlan.billingPolicy.interval` | そのまま |
| `selling_plan_interval_count` | `sellingPlanAllocation.sellingPlan.billingPolicy.intervalCount` | INTEGER変換 |
| `checkout_charge_amount` | `sellingPlanAllocation.checkoutChargeAmount.amount` | DECIMAL変換 |
| `price_adjustment_position` | `MIN(priceAdjustments[].position)` | 最小値取得 |

### 6.2 silver_fact_line_items

| カラム名 | 計算ロジック | 用途 |
|---------|-------------|------|
| `is_subscription` | `selling_plan_id IS NOT NULL` | 定期購入フラグ |
| `purchase_type` | 上記判定ロジック | 初回/継続分類 |
| `is_subscription_start` | `is_subscription AND position = 1` | コホート分析用 |
| `billing_frequency` | `intervalCount || ' ' || interval` | 表示用 |

### 6.3 silver_fact_orders（集計カラム）

| カラム名 | 計算ロジック |
|---------|-------------|
| `has_subscription_items` | `MAX(is_subscription) = 1` |
| `subscription_line_count` | `SUM(CASE WHEN is_subscription THEN 1 ELSE 0 END)` |
| `subscription_first_count` | `SUM(CASE WHEN purchase_type = 'subscription_first' THEN 1 ELSE 0 END)` |
| `subscription_first_sales` | `SUM(CASE WHEN purchase_type = 'subscription_first' THEN net_line_sales ELSE 0 END)` |

---

## 7. 検証方法

### 7.1 GraphQL Playgroundでのテスト

```graphql
# Shopify Admin > Settings > Apps and sales channels > Develop apps
# GraphQL Playground で以下を実行

query TestSellingPlanAllocation {
  orders(first: 5, query: "created_at:>=2024-01-01") {
    edges {
      node {
        name
        lineItems(first: 10) {
          edges {
            node {
              title
              sellingPlanAllocation {
                sellingPlan {
                  id
                  name
                  billingPolicy {
                    ... on SellingPlanRecurringBillingPolicy {
                      interval
                      intervalCount
                    }
                  }
                }
                priceAdjustments {
                  position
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

### 7.2 dbtでの集計検証

```sql
-- 購入タイプ別件数
SELECT
    purchase_type,
    COUNT(*) AS line_count,
    SUM(net_line_sales) AS total_sales
FROM silver_fact_line_items
GROUP BY purchase_type;

-- 期待結果: one_time, subscription_first, subscription_recurring の3種類
```

### 7.3 サブスクリプションアプリとの突合

mikawaya等のサブスクリプションアプリ管理画面の数値と以下を比較:

```sql
SELECT
    DATE_TRUNC('month', order_date_jst) AS month,
    SUM(CASE WHEN purchase_type = 'subscription_first' THEN 1 ELSE 0 END) AS new_subscriptions,
    SUM(CASE WHEN purchase_type = 'subscription_recurring' THEN 1 ELSE 0 END) AS recurring_orders
FROM silver_fact_line_items
WHERE is_subscription = TRUE
GROUP BY 1
ORDER BY 1;
```

---

## 8. 制限事項と注意点

### 8.1 Bulk Operations非対応のAPI

以下はBulk Operationsで取得できないため、別途取得が必要:

| API | 理由 | 代替手段 |
|-----|------|---------|
| `sellingPlanGroups` | Bulk非対応 | 通常GraphQLでページネーション |
| `subscriptionContracts` | Bulk非対応 | 通常GraphQLでページネーション |

### 8.2 サブスクリプションアプリ依存

- **mikawaya**等の日本製アプリがShopify標準API（SubscriptionContract）を使用している場合のみ公式APIで取得可能
- 独自データベース管理の場合はアプリ固有のAPIが必要

### 8.3 priceAdjustments の NULL ケース

- 価格調整がない定期購入プランでは `priceAdjustments` が空配列となる
- この場合、`price_adjustment_position` は NULL となり、`subscription_recurring` に分類される

---

## 9. 変更履歴

| 日付 | 変更内容 | 担当 |
|------|---------|------|
| 2026-01-27 | 初版作成 | - |
