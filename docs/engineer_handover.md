# エンジニア引き継ぎドキュメント

> **作成日**: 2026年1月28日
> **対象**: Shopify API連携・定期購入データパイプライン

---

## 目次

1. [プロジェクト概要](#1-プロジェクト概要)
2. [アーキテクチャ](#2-アーキテクチャ)
3. [ディレクトリ構造](#3-ディレクトリ構造)
4. [Shopify API仕様](#4-shopify-api仕様)
5. [定期購入（初回/継続）判定ロジック](#5-定期購入初回継続判定ロジック)
6. [dbtモデル構成](#6-dbtモデル構成)
7. [テスト方法](#7-テスト方法)
8. [運用手順](#8-運用手順)
9. [トラブルシューティング](#9-トラブルシューティング)

---

## 1. プロジェクト概要

### 1.1 目的

Shopify GraphQL Admin APIから注文データを取得し、売上定義ガバナンスに準拠した形で集計・分析可能にする。

### 1.2 主な機能

| 機能 | 説明 |
|------|------|
| 注文データ取得 | Bulk Operations APIで大量注文を効率取得 |
| 定期購入判定 | 初回/継続を`priceAdjustments.position`で判定 |
| 売上集計 | 割引・返金・送料を分離した正確な売上計算 |
| データ変換 | Bronze→Staging→Intermediate→Silverのメダリオン構造 |

### 1.3 使用技術

- **API**: Shopify GraphQL Admin API 2025-07
- **言語**: TypeScript (Node.js 20+)
- **データ変換**: dbt (BigQuery)
- **テスト**: Jest + カスタムテストランナー

---

## 2. アーキテクチャ

### 2.1 データフロー

```
┌─────────────────────────────────────────────────────────────────┐
│                        データパイプライン                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│   ┌──────────────┐    ┌──────────────┐    ┌──────────────┐     │
│   │   Shopify    │───→│   Bronze     │───→│   Staging    │     │
│   │   Admin API  │    │   (Raw JSON) │    │   (Parsed)   │     │
│   └──────────────┘    └──────────────┘    └──────────────┘     │
│         │                                        │              │
│         │ GraphQL                                │              │
│         │ Bulk Operations                        │              │
│         ▼                                        ▼              │
│   ┌──────────────┐    ┌──────────────┐    ┌──────────────┐     │
│   │  shopify-    │    │ Intermediate │───→│   Silver     │     │
│   │  client      │    │  (Enriched)  │    │   (Fact)     │     │
│   └──────────────┘    └──────────────┘    └──────────────┘     │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### 2.2 レイヤー責務

| レイヤー | 責務 | ファイル形式 |
|---------|------|-------------|
| **Bronze** | 生データ保存（変換なし） | JSON |
| **Staging** | 型変換・正規化 | dbt model |
| **Intermediate** | ビジネスロジック適用 | dbt model |
| **Silver** | 最終ファクトテーブル | dbt model |

---

## 3. ディレクトリ構造

```
shopify_api_architecture/
├── src/shopify-client/          # Shopify APIクライアント
│   ├── src/
│   │   ├── bulk-operations/
│   │   │   └── queries.ts       # GraphQLクエリ定義
│   │   └── types/
│   │       └── order.ts         # TypeScript型定義
│   ├── tests/
│   │   ├── subscription-logic.test.ts  # ユニットテスト
│   │   └── fixtures/
│   │       └── mock-orders.json # テスト用Mockデータ
│   └── scripts/
│       ├── test-subscription-api.ts  # API接続テスト
│       └── create-test-order.ts      # テスト注文作成
│
├── dbt/
│   └── models/
│       ├── staging/             # Stagingモデル
│       │   └── stg_shopify_line_items.sql
│       ├── intermediate/        # Intermediateモデル
│       │   ├── int_line_items_enriched.sql  # ★ 初回/継続判定
│       │   └── int_orders_enriched.sql
│       └── silver/              # Silverモデル
│           ├── silver_fact_line_items.sql   # ライン別ファクト
│           └── silver_fact_orders.sql       # 注文ファクト
│
└── docs/
    ├── production_api_access_approval.md  # 本番API接続承認書
    └── engineer_handover.md               # 本ドキュメント
```

---

## 4. Shopify API仕様

### 4.1 使用するエンドポイント

| エンドポイント | 用途 |
|--------------|------|
| `POST /admin/api/2025-07/graphql.json` | 通常クエリ・Bulk Operations |

### 4.2 必要なアクセススコープ

| スコープ | 用途 |
|---------|------|
| `read_orders` | 注文データ取得 |
| `read_products` | 商品・バリアント取得 |
| `read_customers` | 顧客データ取得（オプション） |

### 4.3 主要なGraphQLフィールド

```graphql
# 注文取得クエリ（抜粋）
orders {
  lineItems {
    sellingPlanAllocation {
      sellingPlan {
        id
        name
        billingPolicy {
          ... on SellingPlanRecurringBillingPolicy {
            interval        # DAY | WEEK | MONTH | YEAR
            intervalCount   # 課金間隔数
            minCycles       # 最低継続回数
            maxCycles       # 最大継続回数
          }
        }
      }
      checkoutChargeAmount { amount currencyCode }
      priceAdjustments {
        position           # ★ 初回/継続判定に使用
        adjustmentValue {
          ... on SellingPlanPricingPolicyPercentageValue { percentage }
          ... on MoneyV2 { amount currencyCode }
        }
      }
    }
  }
}
```

**参照**: `src/shopify-client/src/bulk-operations/queries.ts`

---

## 5. 定期購入（初回/継続）判定ロジック

### 5.1 判定フローチャート

```
┌─────────────────────────────────────────────────────────┐
│              定期購入 判定ロジック                        │
├─────────────────────────────────────────────────────────┤
│                                                         │
│   LineItem                                              │
│       │                                                 │
│       ▼                                                 │
│   sellingPlanAllocation が存在する？                    │
│       │                                                 │
│       ├─ NO ──→ purchase_type = 'one_time'             │
│       │         （通常購入）                            │
│       │                                                 │
│       └─ YES ─→ priceAdjustments.position を確認       │
│                     │                                   │
│                     ├─ position = 1 ──→ 'subscription_first'
│                     │                   （定期初回）    │
│                     │                                   │
│                     └─ position > 1 or NULL ──→ 'subscription_recurring'
│                                             （定期継続）│
│                                                         │
└─────────────────────────────────────────────────────────┘
```

### 5.2 SQLでの実装

```sql
-- int_line_items_enriched.sql
CASE
    WHEN selling_plan_id IS NULL THEN 'one_time'
    WHEN price_adjustment_position = 1 THEN 'subscription_first'
    ELSE 'subscription_recurring'
END AS purchase_type
```

### 5.3 TypeScriptでの実装

```typescript
// tests/subscription-logic.test.ts
function determinePurchaseType(lineItem: LineItem): PurchaseType {
  if (lineItem.sellingPlanAllocation === null) {
    return 'one_time';
  }

  const positions = lineItem.sellingPlanAllocation.priceAdjustments
    ?.map(adj => adj.position)
    .filter(p => p != null) || [];

  const minPosition = positions.length > 0 ? Math.min(...positions) : null;

  if (minPosition === 1) {
    return 'subscription_first';
  }
  return 'subscription_recurring';
}
```

### 5.4 判定例

| ケース | sellingPlan | position | 判定結果 |
|-------|-------------|----------|---------|
| 通常購入 | NULL | - | `one_time` |
| 定期初回 | 存在 | 1 | `subscription_first` |
| 定期2回目 | 存在 | 2 | `subscription_recurring` |
| 定期（調整なし） | 存在 | NULL/空 | `subscription_recurring` |

---

## 6. dbtモデル構成

### 6.1 モデル依存関係

```
bronze_orders
    │
    └─→ stg_shopify_line_items
            │
            └─→ int_line_items_enriched  ★ 初回/継続判定
                    │
                    ├─→ silver_fact_line_items
                    │
                    └─→ silver_fact_orders (集約)
```

### 6.2 主要カラム（silver_fact_line_items）

| カラム | 型 | 説明 |
|--------|-----|------|
| `purchase_type` | STRING | `one_time`, `subscription_first`, `subscription_recurring` |
| `is_subscription` | BOOLEAN | 定期購入フラグ |
| `is_subscription_start` | BOOLEAN | 定期初回フラグ（コホート分析用） |
| `selling_plan_id` | STRING | 定期プランID |
| `selling_plan_name` | STRING | プラン名（例：毎月お届けコース） |
| `billing_frequency` | STRING | 課金頻度（例：1 MONTH） |
| `price_adjustment_position` | INT | 価格調整のposition値 |

### 6.3 主要カラム（silver_fact_orders）

| カラム | 型 | 説明 |
|--------|-----|------|
| `order_subscription_type` | STRING | `one_time_only`, `subscription_first_only`, `subscription_recurring_only`, `mixed` |
| `subscription_first_count` | INT | 定期初回商品数 |
| `subscription_recurring_count` | INT | 定期継続商品数 |
| `subscription_first_sales` | NUMERIC | 定期初回売上 |
| `subscription_recurring_sales` | NUMERIC | 定期継続売上 |

---

## 7. テスト方法

### 7.1 ユニットテスト（Mockデータ）

```bash
cd src/shopify-client
npm run test:subscription
```

**出力例**:
```
============================================================
Subscription Logic Unit Tests
============================================================

Loaded 5 test cases

✅ PASS | TC001: 通常購入のみの注文（定期購入なし）
✅ PASS | TC002: 定期購入 初回注文（position=1）
✅ PASS | TC003: 定期購入 継続注文（position=2、2回目配送）
✅ PASS | TC004: 定期購入 継続注文（priceAdjustmentsが空配列のケース）
✅ PASS | TC005: 混合注文（通常商品 + 定期初回商品）

============================================================
Results: 5 passed, 0 failed
============================================================
```

### 7.2 API接続テスト

```bash
cd src/shopify-client

# .envを設定後
npm run test:api
```

### 7.3 dbtテスト

```bash
cd dbt

# モデル構築
dbt run --select silver_fact_line_items silver_fact_orders

# テスト実行
dbt test --select silver_fact_line_items silver_fact_orders
```

### 7.4 テストケース一覧

| ID | 説明 | 検証内容 |
|----|------|---------|
| TC001 | 通常購入のみ | `purchase_type = 'one_time'` |
| TC002 | 定期初回（position=1） | `purchase_type = 'subscription_first'` |
| TC003 | 定期継続（position=2） | `purchase_type = 'subscription_recurring'` |
| TC004 | 定期継続（position空） | `purchase_type = 'subscription_recurring'` |
| TC005 | 混合注文（通常+定期初回） | `order_subscription_type = 'mixed'` |
| TC006 | 混合注文（定期初回+継続） | `order_subscription_type = 'mixed'` |
| TC007 | 複数priceAdjustments | MIN(position)で判定 |

### 7.5 order_subscription_type の定義

| 値 | 条件 |
|----|------|
| `one_time_only` | 通常商品のみ |
| `subscription_first_only` | 定期初回のみ |
| `subscription_recurring_only` | 定期継続のみ |
| `mixed` | 通常+定期 **または** 定期初回+定期継続 |

---

## 8. 運用手順

### 8.1 日次バッチ実行

```bash
# 1. Shopify APIからデータ取得（Bulk Operations）
npm run bulk:orders

# 2. dbtモデル実行
dbt run --select staging intermediate silver
```

### 8.2 環境変数設定

`.env`ファイル（`env-template.txt`を参照）:

```bash
SHOPIFY_SHOP_DOMAIN=your-store.myshopify.com
SHOPIFY_ACCESS_TOKEN=shpat_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
SHOPIFY_API_VERSION=2025-07
```

### 8.3 ログ確認

```bash
# APIエラー確認
cat logs/shopify-api.log | grep ERROR

# Bulk Operation状態確認
cat logs/bulk-operations.log | tail -100
```

---

## 9. トラブルシューティング

### 9.1 よくある問題

| 問題 | 原因 | 対処 |
|------|------|------|
| `sellingPlanAllocation`がNULL | 開発ストアで定期購入アプリ未インストール | Shopify Subscriptionsアプリをインストール |
| `ACCESS_DENIED`エラー | 権限不足 | アプリの権限スコープを確認 |
| Bulk Operationがタイムアウト | データ量過多 | 日付範囲を狭める |
| `position`が常にNULL | mikawayaがShopify標準APIを使っていない可能性 | mikawaya APIを検討 |

### 9.2 デバッグ方法

```typescript
// API応答の詳細確認
const response = await executeGraphQL(ORDERS_QUERY, { first: 1 });
console.log(JSON.stringify(response, null, 2));
```

### 9.3 連絡先

| 担当 | 連絡先 |
|------|--------|
| データエンジニアリング | (担当部署へお問い合わせください) |
| Shopifyストア管理者 | (担当部署へお問い合わせください) |

---

## 付録: 参考リンク

| ドキュメント | URL |
|-------------|-----|
| Shopify Admin GraphQL API | https://shopify.dev/docs/api/admin-graphql |
| SellingPlanAllocation | https://shopify.dev/docs/api/admin-graphql/latest/objects/SellingPlanAllocation |
| Bulk Operations | https://shopify.dev/docs/api/admin-graphql/latest/mutations/bulkOperationRunQuery |

---

**文書終わり**
