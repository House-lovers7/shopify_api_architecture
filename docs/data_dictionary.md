# データ辞書（Data Dictionary）

> **最終更新**: 2026年1月28日
> **対象**: dbtモデル全レイヤー

---

## 目次

1. [レイヤー構成](#1-レイヤー構成)
2. [Staging Layer](#2-staging-layer)
3. [Intermediate Layer](#3-intermediate-layer)
4. [Silver Layer](#4-silver-layer)
5. [命名規則](#5-命名規則)

---

## 1. レイヤー構成

```
Bronze (Raw JSON)
    │
    └─→ Staging (stg_*)
            │
            └─→ Intermediate (int_*)
                    │
                    └─→ Silver (silver_fact_*, silver_dim_*)
```

| レイヤー | プレフィックス | Materialization | 責務 |
|---------|---------------|-----------------|------|
| Bronze | `bronze_` | table | 生データ保存（変換なし） |
| Staging | `stg_` | view | 型変換・正規化・フラット化 |
| Intermediate | `int_` | view | ビジネスロジック適用 |
| Silver | `silver_fact_`, `silver_dim_` | table | 最終ファクト/ディメンション |

---

## 2. Staging Layer

### 2.1 stg_shopify_line_items

**ソース**: `bronze_shopify_orders.raw_json:lineItems`
**Grain**: 1行 = 1 LineItem

#### カラム定義

| カラム名 | データ型 | Nullable | 説明 |
|---------|---------|----------|------|
| `shopify_order_id` | STRING | NO | 注文ID（数値文字列） |
| `shopify_order_gid` | STRING | NO | 注文GID |
| `order_name` | STRING | NO | 注文番号（#1001形式） |
| `line_item_gid` | STRING | NO | LineItem GID（PK） |
| `line_item_index` | INTEGER | NO | 配列内インデックス |
| `title` | STRING | YES | 商品タイトル |
| `sku` | STRING | YES | SKU |
| `quantity` | INTEGER | NO | 数量 |
| `original_total` | DECIMAL(18,2) | YES | 定価合計 |
| `discounted_total` | DECIMAL(18,2) | YES | 割引後合計 |
| `variant_gid` | STRING | YES | バリアントGID |
| `variant_sku` | STRING | YES | バリアントSKU |
| `variant_barcode` | STRING | YES | バーコード |
| `product_gid` | STRING | YES | 商品GID |
| `vendor` | STRING | YES | ベンダー名 |
| `product_type` | STRING | YES | 商品タイプ |
| `discount_allocated` | DECIMAL(18,2) | NO | 割引配分額 |
| `selling_plan_id` | STRING | YES | 定期プランID |
| `selling_plan_name` | STRING | YES | 定期プラン名 |
| `selling_plan_interval` | STRING | YES | 課金間隔（DAY/WEEK/MONTH/YEAR） |
| `selling_plan_interval_count` | INTEGER | YES | 課金間隔数 |
| `selling_plan_min_cycles` | INTEGER | YES | 最低継続回数 |
| `selling_plan_max_cycles` | INTEGER | YES | 最大継続回数 |
| `checkout_charge_amount` | DECIMAL(18,2) | YES | 請求金額 |
| `checkout_charge_currency` | STRING | YES | 通貨コード |
| `price_adjustment_position` | INTEGER | YES | **価格調整ポジション（1=初回）** |
| `_loaded_at` | TIMESTAMP | NO | データ取得日時 |
| `_source` | STRING | NO | データソース |

---

## 3. Intermediate Layer

### 3.1 int_line_items_enriched

**ソース**: `stg_shopify_line_items`, `int_orders_enriched`
**Grain**: 1行 = 1 LineItem（定期購入判定付き）

#### カラム定義

| カラム名 | データ型 | Nullable | 説明 | 計算ロジック |
|---------|---------|----------|------|-------------|
| `line_item_gid` | STRING | NO | LineItem GID（PK） | - |
| `shopify_order_id` | STRING | NO | 注文ID | - |
| `is_subscription` | BOOLEAN | NO | 定期購入フラグ | `selling_plan_id IS NOT NULL` |
| `purchase_type` | STRING | NO | 購入タイプ | [判定ロジック参照](#購入タイプ判定ロジック) |
| `is_subscription_start` | BOOLEAN | NO | 定期初回フラグ | `is_subscription AND position=1` |
| `billing_frequency` | STRING | YES | 課金頻度 | `{intervalCount} {interval}` |
| `net_line_sales` | DECIMAL(18,2) | YES | 正味売上 | `= discounted_total` |
| `line_discount_amount` | DECIMAL(18,2) | YES | 割引額 | `original_total - discounted_total` |

#### 購入タイプ判定ロジック

```sql
CASE
    WHEN selling_plan_id IS NULL THEN 'one_time'
    WHEN price_adjustment_position = 1 THEN 'subscription_first'
    ELSE 'subscription_recurring'
END AS purchase_type
```

#### purchase_type 値一覧

| 値 | 説明 | 条件 |
|----|------|------|
| `one_time` | 通常購入 | `selling_plan_id IS NULL` |
| `subscription_first` | 定期初回 | `selling_plan_id IS NOT NULL AND position = 1` |
| `subscription_recurring` | 定期継続 | `selling_plan_id IS NOT NULL AND position != 1` |

---

### 3.2 int_orders_enriched

**ソース**: `stg_shopify_orders`
**Grain**: 1行 = 1 Order

#### カラム定義

| カラム名 | データ型 | Nullable | 説明 |
|---------|---------|----------|------|
| `shopify_order_id` | STRING | NO | 注文ID（PK） |
| `shopify_order_gid` | STRING | NO | 注文GID |
| `order_name` | STRING | NO | 注文番号 |
| `created_at_utc` | TIMESTAMP | NO | 作成日時（UTC） |
| `created_at_jst` | TIMESTAMP | NO | 作成日時（JST） |
| `order_date_jst` | DATE | NO | 注文日（JST） |
| `order_month_jst` | DATE | NO | 注文月初日 |
| `order_week_jst` | DATE | NO | 注文週初日 |
| `order_hour_jst` | INTEGER | NO | 注文時間（0-23） |
| `order_day_of_week` | INTEGER | NO | 曜日（1=月〜7=日） |
| `is_cancelled` | BOOLEAN | NO | キャンセル済みフラグ |
| `is_confirmed` | BOOLEAN | NO | 確定済みフラグ |
| `gross_sales_amount` | DECIMAL(18,2) | YES | 粗売上 |
| `discount_amount` | DECIMAL(18,2) | YES | 割引額 |
| `tax_amount` | DECIMAL(18,2) | YES | 税額 |
| `shipping_amount` | DECIMAL(18,2) | YES | 送料 |
| `net_product_sales` | DECIMAL(18,2) | YES | 商品純売上 |
| `net_total_sales` | DECIMAL(18,2) | YES | 純売上合計 |

---

## 4. Silver Layer

### 4.1 silver_fact_line_items

**ソース**: `int_line_items_enriched`
**Grain**: 1行 = 1 LineItem（最終ファクト）

#### カラム定義

| カラム名 | データ型 | Nullable | 説明 | SR |
|---------|---------|----------|------|-----|
| `line_item_key` | STRING | NO | サロゲートキー（PK） | - |
| `line_item_gid` | STRING | NO | ビジネスキー | - |
| `shopify_order_id` | STRING | NO | 注文ID（FK） | - |
| `purchase_type` | STRING | NO | 購入タイプ | SR06 |
| `is_subscription` | BOOLEAN | NO | 定期購入フラグ | SR06 |
| `is_subscription_start` | BOOLEAN | NO | 定期初回フラグ | SR06 |
| `gross_line_sales` | DECIMAL(18,2) | YES | 粗売上 | SR01 |
| `net_line_sales` | DECIMAL(18,2) | YES | 純売上 | SR01 |
| `line_discount_amount` | DECIMAL(18,2) | YES | 割引額 | SR02 |

---

### 4.2 silver_fact_orders

**ソース**: `int_orders_enriched`, `int_line_items_enriched`
**Grain**: 1行 = 1 Order（定期購入集計付き）

#### 基本カラム

| カラム名 | データ型 | Nullable | 説明 |
|---------|---------|----------|------|
| `order_key` | STRING | NO | サロゲートキー（PK） |
| `shopify_order_id` | STRING | NO | ビジネスキー |
| `shopify_order_gid` | STRING | NO | GraphQL GID |
| `order_name` | STRING | NO | 注文番号 |
| `created_at_utc` | TIMESTAMP | NO | 作成日時（UTC） |
| `created_at_jst` | TIMESTAMP | NO | 作成日時（JST） |
| `order_date_jst` | DATE | NO | 注文日 |

#### 金額カラム

| カラム名 | データ型 | 説明 | SR |
|---------|---------|------|-----|
| `gross_sales_amount` | DECIMAL(18,2) | 粗売上 | SR01 |
| `current_total_price` | DECIMAL(18,2) | 現在の合計金額 | SR01 |
| `discount_amount` | DECIMAL(18,2) | 割引合計 | SR02 |
| `tax_amount` | DECIMAL(18,2) | 税額 | SR01 |
| `shipping_amount` | DECIMAL(18,2) | 送料 | SR03 |
| `net_product_sales` | DECIMAL(18,2) | 商品純売上 | SR01 |
| `net_total_sales` | DECIMAL(18,2) | 純売上合計 | SR01 |

#### 定期購入集計カラム

| カラム名 | データ型 | 説明 |
|---------|---------|------|
| `has_subscription_items` | BOOLEAN | 定期商品を含むか |
| `subscription_line_count` | INTEGER | 定期商品アイテム数 |
| `total_line_count` | INTEGER | 全アイテム数 |
| `subscription_first_count` | INTEGER | 定期初回アイテム数 |
| `subscription_recurring_count` | INTEGER | 定期継続アイテム数 |
| `one_time_count` | INTEGER | 通常商品アイテム数 |
| `subscription_first_sales` | DECIMAL(18,2) | 定期初回売上 |
| `subscription_recurring_sales` | DECIMAL(18,2) | 定期継続売上 |
| `one_time_sales` | DECIMAL(18,2) | 通常商品売上 |
| `order_subscription_type` | STRING | 注文の定期購入タイプ |

#### order_subscription_type 値一覧

| 値 | 説明 | 条件 |
|----|------|------|
| `one_time_only` | 通常商品のみ | 全アイテムが通常購入 |
| `subscription_first_only` | 定期初回のみ | 全アイテムが定期初回 |
| `subscription_recurring_only` | 定期継続のみ | 全アイテムが定期継続 |
| `mixed` | 混合 | 複数タイプが混在 |

#### 判定ロジック

```sql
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

---

## 5. 命名規則

### 5.1 カラム命名規則

| パターン | 説明 | 例 |
|---------|------|-----|
| `*_id` | ID（文字列） | `shopify_order_id` |
| `*_gid` | GraphQL Global ID | `line_item_gid` |
| `*_key` | サロゲートキー | `order_key` |
| `*_at_utc` | UTC タイムスタンプ | `created_at_utc` |
| `*_at_jst` | JST タイムスタンプ | `created_at_jst` |
| `*_date_jst` | JST 日付 | `order_date_jst` |
| `*_amount` | 金額 | `discount_amount` |
| `*_count` | 件数 | `subscription_line_count` |
| `*_sales` | 売上金額 | `net_line_sales` |
| `is_*` | ブールフラグ | `is_subscription` |
| `has_*` | 存在フラグ | `has_subscription_items` |

### 5.2 テーブル命名規則

| プレフィックス | 用途 | 例 |
|---------------|------|-----|
| `bronze_` | 生データ | `bronze_shopify_orders` |
| `stg_` | ステージング | `stg_shopify_line_items` |
| `int_` | 中間テーブル | `int_line_items_enriched` |
| `silver_fact_` | ファクトテーブル | `silver_fact_orders` |
| `silver_dim_` | ディメンションテーブル | `silver_dim_products` |

---

**文書終わり**
