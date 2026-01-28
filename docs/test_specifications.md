# テストケース仕様書

> **最終更新**: 2026年1月28日
> **対象**: 定期購入判定ロジック

---

## 目次

1. [テスト概要](#1-テスト概要)
2. [テストケース詳細](#2-テストケース詳細)
3. [テストデータ構造](#3-テストデータ構造)
4. [実行方法](#4-実行方法)
5. [カバレッジ](#5-カバレッジ)

---

## 1. テスト概要

### 1.1 テスト種別

| 種別 | ファイル | 説明 |
|------|---------|------|
| TypeScript ユニットテスト | `tests/subscription-logic.test.ts` | 判定ロジックの単体テスト |
| TypeScript 型検証テスト | `tests/type-validation.test.ts` | 型定義の整合性テスト |
| dbt ユニットテスト | `tests/unit/test_subscription_logic.yml` | SQL判定ロジックのテスト |
| dbt 注文集計テスト | `tests/unit/test_order_subscription_aggregation.yml` | 注文レベル集計のテスト |

### 1.2 テスト対象

| 対象 | テスト内容 |
|------|-----------|
| `purchase_type` 判定 | one_time / subscription_first / subscription_recurring |
| `order_subscription_type` 集計 | one_time_only / subscription_first_only / subscription_recurring_only / mixed |
| `is_subscription` フラグ | true / false |
| `is_subscription_start` フラグ | true / false |

---

## 2. テストケース詳細

### TC001: 通常購入のみの注文

**目的**: 定期購入プランが設定されていない注文が正しく `one_time` と判定されることを検証

**入力データ**:
```json
{
  "id": "gid://shopify/Order/1001",
  "name": "#1001",
  "lineItems": [{
    "id": "gid://shopify/LineItem/10011",
    "title": "通常商品A",
    "sellingPlanAllocation": null
  }]
}
```

**期待結果**:
| フィールド | 期待値 |
|-----------|--------|
| `is_subscription` | `false` |
| `purchase_type` | `"one_time"` |
| `is_subscription_start` | `false` |
| `order_subscription_type` | `"one_time_only"` |

---

### TC002: 定期購入 初回注文（position=1）

**目的**: `priceAdjustments.position = 1` の場合に `subscription_first` と判定されることを検証

**入力データ**:
```json
{
  "id": "gid://shopify/Order/1002",
  "name": "#1002",
  "lineItems": [{
    "id": "gid://shopify/LineItem/10021",
    "title": "定期便サプリメントB",
    "sellingPlanAllocation": {
      "sellingPlan": {
        "id": "gid://shopify/SellingPlan/50001",
        "name": "毎月お届けコース",
        "billingPolicy": {
          "interval": "MONTH",
          "intervalCount": 1,
          "minCycles": 3
        }
      },
      "priceAdjustments": [{ "position": 1 }]
    }
  }]
}
```

**期待結果**:
| フィールド | 期待値 |
|-----------|--------|
| `is_subscription` | `true` |
| `purchase_type` | `"subscription_first"` |
| `is_subscription_start` | `true` |
| `selling_plan_interval` | `"MONTH"` |
| `selling_plan_interval_count` | `1` |
| `order_subscription_type` | `"subscription_first_only"` |

---

### TC003: 定期購入 継続注文（position=2）

**目的**: `priceAdjustments.position = 2` の場合に `subscription_recurring` と判定されることを検証

**入力データ**:
```json
{
  "sellingPlanAllocation": {
    "sellingPlan": { "id": "...", "name": "毎月お届けコース" },
    "priceAdjustments": [{ "position": 2 }]
  }
}
```

**期待結果**:
| フィールド | 期待値 |
|-----------|--------|
| `is_subscription` | `true` |
| `purchase_type` | `"subscription_recurring"` |
| `is_subscription_start` | `false` |
| `order_subscription_type` | `"subscription_recurring_only"` |

---

### TC004: 定期購入 継続注文（priceAdjustmentsが空配列）

**目的**: `priceAdjustments` が空配列の場合でも正しく `subscription_recurring` と判定されることを検証

**入力データ**:
```json
{
  "sellingPlanAllocation": {
    "sellingPlan": { "id": "...", "name": "毎月お届けコース" },
    "priceAdjustments": []
  }
}
```

**期待結果**:
| フィールド | 期待値 |
|-----------|--------|
| `is_subscription` | `true` |
| `purchase_type` | `"subscription_recurring"` |
| `is_subscription_start` | `false` |
| `price_adjustment_position` | `null` |

---

### TC005: 混合注文（通常商品 + 定期初回商品）

**目的**: 1つの注文に通常商品と定期初回商品が混在する場合に `mixed` と判定されることを検証

**入力データ**:
```json
{
  "id": "gid://shopify/Order/1005",
  "lineItems": [
    {
      "id": "gid://shopify/LineItem/10051",
      "title": "通常商品",
      "sellingPlanAllocation": null
    },
    {
      "id": "gid://shopify/LineItem/10052",
      "title": "定期商品",
      "sellingPlanAllocation": {
        "priceAdjustments": [{ "position": 1 }]
      }
    }
  ]
}
```

**期待結果**:
| フィールド | 期待値 |
|-----------|--------|
| `has_subscription_items` | `true` |
| `subscription_line_count` | `1` |
| `subscription_first_count` | `1` |
| `one_time_count` | `1` |
| `order_subscription_type` | `"mixed"` |

---

### TC006: 混合注文（定期初回 + 定期継続）

**目的**: 定期初回と定期継続が混在する注文が正しく `mixed` と判定されることを検証

**背景**: 新規定期商品と既存継続商品を同時購入するケース

**入力データ**:
```json
{
  "id": "gid://shopify/Order/1006",
  "lineItems": [
    {
      "id": "gid://shopify/LineItem/10061",
      "title": "新規定期商品",
      "sellingPlanAllocation": {
        "priceAdjustments": [{ "position": 1 }]
      }
    },
    {
      "id": "gid://shopify/LineItem/10062",
      "title": "継続定期商品",
      "sellingPlanAllocation": {
        "priceAdjustments": [{ "position": 2 }]
      }
    }
  ]
}
```

**期待結果**:
| フィールド | 期待値 |
|-----------|--------|
| `has_subscription_items` | `true` |
| `subscription_line_count` | `2` |
| `subscription_first_count` | `1` |
| `subscription_recurring_count` | `1` |
| `one_time_count` | `0` |
| `order_subscription_type` | `"mixed"` |

---

### TC007: 複数priceAdjustmentsがある場合

**目的**: 複数のpriceAdjustmentsがある場合に `MIN(position)` で判定されることを検証

**入力データ**:
```json
{
  "sellingPlanAllocation": {
    "priceAdjustments": [
      { "position": 1, "adjustmentValue": { "percentage": 20 } },
      { "position": 2, "adjustmentValue": { "percentage": 10 } }
    ]
  }
}
```

**期待結果**:
| フィールド | 期待値 |
|-----------|--------|
| `price_adjustment_position` | `1` (MIN) |
| `purchase_type` | `"subscription_first"` |
| `is_subscription_start` | `true` |

---

## 3. テストデータ構造

### 3.1 モックデータファイル

**ファイル**: `tests/fixtures/mock-orders.json`

```json
{
  "description": "Shopify API Response Mock Data",
  "testCases": [
    {
      "id": "TC001",
      "description": "テストケース説明",
      "order": { /* Shopify API形式 */ },
      "expected": {
        "lineItems": [ /* 期待するLineItem結果 */ ],
        "order": { /* 期待するOrder集計結果 */ }
      }
    }
  ]
}
```

### 3.2 dbtテストデータ

**ファイル**: `tests/unit/test_subscription_logic.yml`

```yaml
unit_tests:
  - name: test_one_time_purchase
    model: int_line_items_enriched
    given:
      - input: ref('stg_shopify_line_items')
        rows:
          - line_item_gid: "gid://..."
            selling_plan_id: null
    expect:
      rows:
        - line_item_gid: "gid://..."
          purchase_type: "one_time"
```

---

## 4. 実行方法

### 4.1 TypeScriptテスト

```bash
cd src/shopify-client

# 定期購入ロジックテスト
npm run test:subscription

# 型検証テスト
npm run test:types

# 全テスト実行
npm run test:all
```

### 4.2 dbtテスト

```bash
cd dbt

# 全ユニットテスト実行
dbt test --select "unit_test:*"

# 特定テスト実行
dbt test --select test_subscription_logic
```

### 4.3 出力例

```
============================================================
Subscription Logic Unit Tests
============================================================

Loaded 7 test cases

✅ PASS | TC001: 通常購入のみの注文（定期購入なし）
✅ PASS | TC002: 定期購入 初回注文（position=1）
✅ PASS | TC003: 定期購入 継続注文（position=2、2回目配送）
✅ PASS | TC004: 定期購入 継続注文（priceAdjustmentsが空配列のケース）
✅ PASS | TC005: 混合注文（通常商品 + 定期初回商品）
✅ PASS | TC006: 混合注文（定期初回 + 定期継続）
✅ PASS | TC007: 複数priceAdjustmentsがある場合（MIN値を取得）

============================================================
Results: 7 passed, 0 failed
============================================================
```

---

## 5. カバレッジ

### 5.1 判定パターンカバレッジ

| パターン | テストケース | カバー状況 |
|---------|-------------|-----------|
| 通常購入 | TC001 | ✅ |
| 定期初回（position=1） | TC002 | ✅ |
| 定期継続（position=2） | TC003 | ✅ |
| 定期継続（position空） | TC004 | ✅ |
| 通常+定期混合 | TC005 | ✅ |
| 初回+継続混合 | TC006 | ✅ |
| 複数priceAdjustments | TC007 | ✅ |

### 5.2 order_subscription_type カバレッジ

| 値 | テストケース | カバー状況 |
|----|-------------|-----------|
| `one_time_only` | TC001 | ✅ |
| `subscription_first_only` | TC002 | ✅ |
| `subscription_recurring_only` | TC003, TC004 | ✅ |
| `mixed` | TC005, TC006 | ✅ |

### 5.3 未カバーのエッジケース

| ケース | 理由 | 対応予定 |
|-------|------|---------|
| キャンセル済み注文 | 判定ロジックに影響なし | 不要 |
| 返金済み注文 | 判定ロジックに影響なし | 不要 |
| 複数定期プラン混合 | 実運用で発生可能性低 | 必要時追加 |

---

## 変更履歴

| バージョン | 日付 | 変更内容 |
|-----------|------|---------|
| 1.0 | 2026-01-28 | 初版作成（TC001-TC007） |

---

**文書終わり**
