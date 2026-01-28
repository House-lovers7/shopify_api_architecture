# 定期購入判定ロジック仕様書

> **最終更新**: 2026年1月28日
> **バージョン**: 1.0
> **ステータス**: 承認済み

---

## 目次

1. [概要](#1-概要)
2. [データソース](#2-データソース)
3. [判定ロジック詳細](#3-判定ロジック詳細)
4. [注文レベル集計](#4-注文レベル集計)
5. [エッジケース](#5-エッジケース)
6. [実装コード](#6-実装コード)
7. [検証方法](#7-検証方法)

---

## 1. 概要

### 1.1 目的

Shopify GraphQL APIから取得した注文データに対し、各LineItemが「通常購入」「定期購入初回」「定期購入継続」のいずれであるかを判定する。

### 1.2 ビジネス要件

| 要件ID | 内容 |
|--------|------|
| SR06-1 | 定期購入初回と継続を区別できること |
| SR06-2 | 定期初回のみを抽出してコホート分析に使用できること |
| SR06-3 | 注文単位で定期購入タイプを集計できること |

### 1.3 用語定義

| 用語 | 定義 |
|------|------|
| **通常購入 (one_time)** | 定期購入プランに紐づかない購入 |
| **定期初回 (subscription_first)** | 定期購入の最初の注文 |
| **定期継続 (subscription_recurring)** | 定期購入の2回目以降の注文 |
| **SellingPlan** | Shopifyの定期購入プラン |
| **priceAdjustments** | 定期購入の価格調整配列 |
| **position** | 価格調整の適用順序（1=初回） |

---

## 2. データソース

### 2.1 API フィールド

```
Order
└── lineItems[]
    └── sellingPlanAllocation
        ├── sellingPlan
        │   ├── id         → selling_plan_id
        │   └── name       → selling_plan_name
        └── priceAdjustments[]
            └── position   → price_adjustment_position
```

### 2.2 判定に使用するフィールド

| フィールド | 型 | 説明 |
|-----------|-----|------|
| `sellingPlanAllocation` | Object/null | 定期購入情報（nullなら通常購入） |
| `sellingPlan.id` | String | 定期プランID |
| `priceAdjustments[].position` | Integer | 価格調整の位置（1=初回） |

---

## 3. 判定ロジック詳細

### 3.1 フローチャート

```
┌─────────────────────────────────────────────────────────────┐
│              LineItem 定期購入判定フロー                      │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│                     START                                   │
│                       │                                     │
│                       ▼                                     │
│   ┌───────────────────────────────────────┐                │
│   │ sellingPlanAllocation が存在する？     │                │
│   └───────────────────────────────────────┘                │
│                       │                                     │
│         ┌─────────────┴─────────────┐                      │
│         │                           │                      │
│        NO                          YES                     │
│         │                           │                      │
│         ▼                           ▼                      │
│   ┌───────────┐     ┌───────────────────────────────┐     │
│   │ one_time  │     │ priceAdjustments から         │     │
│   │ (通常購入) │     │ MIN(position) を取得           │     │
│   └───────────┘     └───────────────────────────────┘     │
│                                     │                      │
│                                     ▼                      │
│                     ┌───────────────────────────────┐     │
│                     │ position = 1 ?                │     │
│                     └───────────────────────────────┘     │
│                                     │                      │
│                       ┌─────────────┴─────────────┐       │
│                       │                           │       │
│                      YES                         NO       │
│                       │                     (or NULL)     │
│                       ▼                           ▼       │
│               ┌────────────────┐    ┌────────────────────┐│
│               │subscription_   │    │subscription_       ││
│               │first           │    │recurring           ││
│               │(定期初回)       │    │(定期継続)          ││
│               └────────────────┘    └────────────────────┘│
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 判定条件表

| 条件 | selling_plan_id | position | 結果 |
|------|----------------|----------|------|
| 通常購入 | NULL | - | `one_time` |
| 定期初回 | NOT NULL | 1 | `subscription_first` |
| 定期2回目 | NOT NULL | 2 | `subscription_recurring` |
| 定期3回目以降 | NOT NULL | 3+ | `subscription_recurring` |
| 定期（調整なし） | NOT NULL | NULL/空 | `subscription_recurring` |

### 3.3 position の意味

Shopifyの `priceAdjustments.position` は、価格調整が適用される順序を示す:

| position | 意味 | 一般的な用途 |
|----------|------|-------------|
| 1 | 初回購入 | 初回割引（例: 20%OFF） |
| 2 | 2回目購入 | 通常価格または継続割引 |
| 3+ | 3回目以降 | 長期継続割引 |
| NULL/空 | 調整なし | 全期間同一価格 |

---

## 4. 注文レベル集計

### 4.1 order_subscription_type の定義

| 値 | 条件 |
|----|------|
| `one_time_only` | 全LineItemが通常購入 |
| `subscription_first_only` | 全LineItemが定期初回 |
| `subscription_recurring_only` | 全LineItemが定期継続 |
| `mixed` | 複数タイプが混在 |

### 4.2 mixed の判定条件

以下のいずれかに該当する場合:

1. **通常 + 定期**: `subscription_line_count > 0 AND one_time_count > 0`
2. **初回 + 継続**: `subscription_first_count > 0 AND subscription_recurring_count > 0`

### 4.3 判定フロー

```
┌─────────────────────────────────────────────────────────────┐
│              order_subscription_type 判定フロー              │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   first_count > 0 AND recurring_count = 0 AND one_time = 0 │
│   └─→ subscription_first_only                              │
│                                                             │
│   recurring_count > 0 AND first_count = 0 AND one_time = 0 │
│   └─→ subscription_recurring_only                          │
│                                                             │
│   one_time_count > 0 AND subscription_count = 0            │
│   └─→ one_time_only                                        │
│                                                             │
│   (subscription_count > 0 AND one_time > 0)                │
│   OR (first_count > 0 AND recurring_count > 0)             │
│   └─→ mixed                                                │
│                                                             │
│   ELSE                                                      │
│   └─→ one_time_only (フォールバック)                        │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

---

## 5. エッジケース

### 5.1 複数priceAdjustmentsがある場合

**ケース**: 1つのLineItemに複数のpriceAdjustmentsがある場合

**対応**: `MIN(position)` を取得して判定

```
priceAdjustments: [
  { position: 1, adjustmentValue: { percentage: 20 } },  // 初回20%OFF
  { position: 2, adjustmentValue: { percentage: 10 } }   // 2回目10%OFF
]
→ MIN(1, 2) = 1 → subscription_first
```

### 5.2 priceAdjustmentsが空配列の場合

**ケース**: `sellingPlanAllocation` は存在するが `priceAdjustments` が空

**対応**: position = NULL として処理 → `subscription_recurring`

### 5.3 定期初回 + 定期継続の混合注文

**ケース**: 新規定期商品と既存定期商品を同時購入

**対応**: `order_subscription_type = 'mixed'`

```
Order #1006:
  - LineItem A: subscription_first (新規定期)
  - LineItem B: subscription_recurring (継続分)
→ order_subscription_type = 'mixed'
```

---

## 6. 実装コード

### 6.1 SQL (dbt)

**ファイル**: `dbt/models/intermediate/int_line_items_enriched.sql`

```sql
-- 購入タイプ判定
CASE
    WHEN selling_plan_id IS NULL THEN 'one_time'
    WHEN price_adjustment_position = 1 THEN 'subscription_first'
    ELSE 'subscription_recurring'
END AS purchase_type
```

**ファイル**: `dbt/models/silver/silver_fact_orders.sql`

```sql
-- 注文タイプ判定
CASE
    WHEN subscription_first_count > 0
         AND subscription_recurring_count = 0
         AND one_time_count = 0
        THEN 'subscription_first_only'
    WHEN subscription_recurring_count > 0
         AND subscription_first_count = 0
         AND one_time_count = 0
        THEN 'subscription_recurring_only'
    WHEN one_time_count > 0
         AND subscription_line_count = 0
        THEN 'one_time_only'
    WHEN (subscription_line_count > 0 AND one_time_count > 0)
         OR (subscription_first_count > 0 AND subscription_recurring_count > 0)
        THEN 'mixed'
    ELSE 'one_time_only'
END AS order_subscription_type
```

### 6.2 TypeScript

**ファイル**: `src/shopify-client/tests/subscription-logic.test.ts`

```typescript
// 購入タイプ判定
const purchase_type: PurchaseType =
  extracted.selling_plan_id === null
    ? "one_time"
    : extracted.price_adjustment_position === 1
      ? "subscription_first"
      : "subscription_recurring";
```

---

## 7. 検証方法

### 7.1 ユニットテスト

| テストID | 説明 | 期待結果 |
|---------|------|---------|
| TC001 | 通常購入のみ | `one_time` |
| TC002 | 定期初回（position=1） | `subscription_first` |
| TC003 | 定期継続（position=2） | `subscription_recurring` |
| TC004 | 定期継続（position空） | `subscription_recurring` |
| TC005 | 通常 + 定期初回 | `mixed` |
| TC006 | 定期初回 + 定期継続 | `mixed` |
| TC007 | 複数priceAdjustments | MIN(position)で判定 |

### 7.2 テスト実行コマンド

```bash
# TypeScriptテスト
cd src/shopify-client
npm run test:subscription

# dbtテスト
cd dbt
dbt test --select "unit_test:*"
```

### 7.3 検証クエリ

```sql
-- 購入タイプ別件数確認
SELECT
    purchase_type,
    COUNT(*) AS line_item_count,
    SUM(net_line_sales) AS total_sales
FROM silver_fact_line_items
GROUP BY purchase_type
ORDER BY purchase_type;

-- 注文タイプ別件数確認
SELECT
    order_subscription_type,
    COUNT(*) AS order_count,
    SUM(net_total_sales) AS total_sales
FROM silver_fact_orders
GROUP BY order_subscription_type
ORDER BY order_subscription_type;
```

---

## 変更履歴

| バージョン | 日付 | 変更内容 |
|-----------|------|---------|
| 1.0 | 2026-01-28 | 初版作成 |

---

**文書終わり**
