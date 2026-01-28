# Shopify API × Medallion アーキテクチャ 実装計画

> 作成日: 2026-01-26
> 最終更新: 2026-01-26

---

## 背景・プロジェクト目的

### なぜこのデータ基盤が必要か

自社ECのCDP/データ基盤を「Shopifyを起点」に再構築する。現状の課題は以下：

1. **売上定義の不統一**: 総売上・純売上の定義が部門間で異なり、数字の突合に時間がかかる
2. **返品・返金の追跡困難**: CSVエクスポートでは返品データが取得できず、純売上の正確な計算が困難
3. **速報値と確定値の混在**: いつの時点で「確定」とするかの定義がなく、レポート間で数字が異なる
4. **基幹システムとの乖離**: G-BASE/SAPの売上とShopifyの売上が一致しない原因が特定できない

### 解決アプローチ: Medallionアーキテクチャ

```
【Bronze層】ほぼ生データ
  - Shopify API/Webhook → raw_json保存
  - G-BASE/SAP → 基幹データそのまま
  - 広告プラットフォーム → 各種レポート

【Silver層】ビジネスルール適用
  - SR01〜SR09のルールを実装
  - 売上定義・キャンセル・返品・確定判定を統一
  - 基幹マスタとの名寄せ完了

【Gold層】分析用マート
  - G01〜G06の用途別マート
  - 各部門のダッシュボード用
```

### 関係者とニーズ

| 関係者 | 主なニーズ | 関連Gold |
|:-------|:----------|:--------|
| 経営/FP&A | 月次ブランド別PL（G-BASEと整合） | G02 |
| マーケ | 日次売上速報、キャンペーン効果測定 | G01, G05 |
| CRM | 顧客LTV、リピート分析 | G03 |
| 物流 | 在庫×需要予測 | G06 |

---

## 技術スタック（確定）

| レイヤー | 技術 | 理由 |
|:--------|:-----|:-----|
| API連携 | **TypeScript** | Shopify公式SDK、非同期ネイティブ |
| Webhook受信 | **AWS Lambda** (TypeScript) | コールドスタート性能、スケーラビリティ |
| DWH | **Snowflake + BigQuery** | Snowflake(メイン)、BigQuery(GA4連携) |
| データ変換 | **dbt (Python)** | Snowflake/BigQuery両対応 |
| オーケストレーション | 要選定 | Airflow / Dagster / dbt Cloud |

---

## Shopify API 調査結果

### 重要な発見事項

#### 1. REST API のレガシー化（確度A: 公式発表済み）

> **2024年10月1日**: REST Admin APIがレガシーAPIに指定
> **2025年4月1日**: 新規パブリックアプリはGraphQL Admin APIのみ

**影響**: 新規開発はGraphQL前提で設計すべき。

#### 2. Order オブジェクトの金額フィールド（確度A: API仕様確認済み）

| フィールド | 意味 | 用途 |
|:----------|:-----|:-----|
| `totalPriceSet` | 注文時点の合計 | GMV計算 |
| `currentTotalPriceSet` | **返品・編集後**の現在合計 | **純売上計算に使用** |
| `currentSubtotalPriceSet` | 返品後の小計 | 商品売上 |
| `currentTotalDiscountsSet` | 返品後の割引合計 | 割引分析 |
| `currentShippingPriceSet` | 返品後の送料 | 送料分析 |
| `currentTotalTaxSet` | 返品後の税金 | 税金計算 |

**重要**: `current*` 系フィールドはShopifyが返品・編集を反映して自動計算済み。純売上計算ではこれを使用する。

#### 3. Refund/RefundLineItem の構造（確度A: API仕様確認済み）

```
Order
└── refunds[]                    # 複数回の返金に対応
    ├── id
    ├── createdAt
    ├── totalRefundedSet         # この返金の合計金額
    ├── refundLineItems[]        # 商品別の返品明細
    │   ├── lineItem.id          # 元の注文明細への参照
    │   ├── quantity             # 返品数量
    │   ├── subtotalSet          # 返品金額
    │   └── restockType          # CANCEL / RETURN / NO_RESTOCK
    ├── refundShippingLines[]    # 送料の返金
    └── transactions[]           # 返金トランザクション
```

**CSVでは取得不可**: Refund関連はすべてAPI必須。

#### 4. DiscountApplication の種類（確度A: API仕様確認済み）

```
discountApplications (union type)
├── DiscountCodeApplication      # クーポンコード → code フィールドあり
├── ManualDiscountApplication    # 手動割引 → title のみ
├── AutomaticDiscountApplication # 自動割引 → title のみ
└── ScriptDiscountApplication    # Shopify Script → title のみ
```

#### 5. Webhook の制約（確度A: 公式ドキュメント確認済み）

| 制約 | 値 | 影響 |
|:-----|:---|:-----|
| 最大登録数 | 100件 | 大規模アプリでは不足の可能性 |
| レスポンス要求 | 10秒以内 | 非同期処理必須 |
| リトライ回数 | 最大19回（48時間） | 失敗時の復旧猶予あり |
| 連続失敗時 | 自動削除 | モニタリング必須 |
| ペイロード署名 | HMAC-SHA256 | 検証実装必須 |

#### 6. 60日制限（確度A: 公式ドキュメント確認済み）

> デフォルトでは過去60日分の注文のみアクセス可能

**対策**: `read_all_orders` スコープを申請・承認を得る。

#### 7. レートリミット（確度A: 公式ドキュメント確認済み）

| API | 制限 | バケットサイズ |
|:----|:-----|:-------------|
| GraphQL | 50ポイント/秒 | 2,000〜20,000（プラン依存） |
| REST | 2リクエスト/秒 | 40リクエスト |
| Bulk Operations | **制限なし** | 同時実行1件のみ |

**重要**: 大量データ取得は**Bulk Operations**を使えばレートリミットを回避できる。

---

## SR別 必要オブジェクト

| SR | 要件 | Shopifyオブジェクト | 依存度 |
|:---|:-----|:-------------------|:-------|
| SR01 | 総売上/純売上 | Order, LineItem, Refund, Transaction | A |
| SR02 | クーポン・値引き | DiscountApplication, DiscountCode, DiscountAllocation | B |
| SR03 | 送料・決済手数料 | ShippingLine, Transaction, OrderTransaction | B |
| SR04 | キャンセル | Order (cancelledAt, cancelReason) | A |
| SR05 | 返品・返金 | Refund, RefundLineItem, Return, Transaction | B |
| SR06 | 定期/サブスク | SellingPlan, SubscriptionContract, LineItem.sellingPlanAllocation | **C** |
| SR07 | 速報vs確定 | Order (displayFinancialStatus, displayFulfillmentStatus) | A |
| SR08 | ブランド/商品マスタ | Product, ProductVariant, Collection, Metafield | A |
| SR09 | 配信除外セグメント | Customer, CustomerTag, CustomerMetafield | A〜B |

---

## Bronze/Silverスキーマ設計

### Bronze層テーブル

| テーブル | 粒度 | 主キー | ソース |
|:--------|:-----|:------|:------|
| `bronze_shopify_orders` | 注文 | (shopify_order_id, _loaded_at) | API/Webhook |
| `bronze_shopify_refunds` | 返金 | (shopify_refund_id, _loaded_at) | API/Webhook |
| `bronze_shopify_transactions` | 取引 | (shopify_transaction_id, _loaded_at) | API |
| `bronze_shopify_products` | 商品 | (shopify_product_id, _loaded_at) | API |
| `bronze_shopify_customers` | 顧客 | (shopify_customer_id, _loaded_at) | API/Webhook |

### Silver層テーブル

| テーブル | 種別 | 粒度 | 主キー |
|:--------|:-----|:-----|:------|
| `silver_fact_orders` | Fact | 注文 | order_key |
| `silver_fact_order_lines` | Fact | 注文明細 | order_line_key |
| `silver_fact_refunds` | Fact | 返金 | refund_key |
| `silver_fact_refund_lines` | Fact | 返金明細 | refund_line_key |
| `silver_dim_products` | Dim | 商品 | product_key |
| `silver_dim_customers` | Dim | 顧客 | customer_key |
| `silver_dim_discounts` | Dim | 割引 | discount_key |

---

## 実装工程

### Phase 1: データ取得基盤

| ステップ | 作業 | 成果物 |
|:--------|:-----|:------|
| 1-1 | Shopify Private App作成、スコープ申請 | API認証情報 |
| 1-2 | TypeScript Shopifyクライアント実装 | src/shopify-client |
| 1-3 | Bulk Operations実装 | 初期データ取得 |
| 1-4 | Webhook受信Lambda構築 | infra/lambda |
| 1-5 | Bronze層テーブル作成 | Snowflakeテーブル |

### Phase 2: dbt Bronze→Silver変換

```
dbt/models/
├── staging/           # Bronze→Staging（JSON展開）
│   ├── stg_shopify_orders.sql
│   ├── stg_shopify_line_items.sql
│   ├── stg_shopify_refunds.sql
│   └── stg_shopify_products.sql
├── intermediate/      # ビジネスルール適用
│   ├── int_orders_enriched.sql      # SR01,02,03,04,07
│   ├── int_order_lines_enriched.sql # SR02,06
│   └── int_refunds_enriched.sql     # SR05
└── silver/            # 最終Silver
    ├── silver_fact_orders.sql
    ├── silver_fact_order_lines.sql
    ├── silver_fact_refunds.sql
    ├── silver_dim_products.sql
    └── silver_dim_customers.sql
```

### Phase 3: テスト・検証

| テスト | 対象 | 内容 |
|:-------|:-----|:-----|
| Schema | 全テーブル | not_null, unique, relationships |
| Data | silver_fact_orders | net_sales >= 0 |
| Custom | 全体 | G-BASE突合（±1%以内） |

### Phase 4: Gold層構築

| マート | 主なソース | 更新頻度 |
|:-------|:----------|:--------|
| G01: 日次売上 | silver_fact_orders | 日次 |
| G02: 月次ブランド別PL | silver_fact_orders + dim_products | 月次 |
| G03: 顧客LTV | silver_fact_orders + dim_customers | 日次 |
| G05: キャンペーン効果 | silver_fact_orders + dim_discounts | 日次 |

---

## 実装優先度

| 優先度 | SR | 理由 |
|:-------|:---|:-----|
| **P0** | SR01, SR04, SR07 | Shopify専門不要、API+dbtで完結 |
| **P1** | SR02, SR03, SR05 | API必須だが実装可能 |
| **P2** | SR08, SR09 | 基幹連携が必要 |
| **P3** | SR06 | **サブスク未導入のため後回し** |

---

## 次のアクション

1. [x] サブスクリプションアプリの利用状況確認 → 未導入、SR06は後回し
2. [x] 言語選定 → TypeScript + Python
3. [ ] Shopify Private App作成、`read_all_orders` スコープ申請
4. [ ] DWH環境セットアップ（Snowflake + BigQuery）
5. [ ] TypeScript Shopifyクライアント実装
6. [ ] Webhook受信Lambda構築
7. [ ] dbtプロジェクト初期化

---

## Appendix A: GraphQL クエリ例

### A-1. 注文一覧取得（Bulk Operations用）

```graphql
mutation {
  bulkOperationRunQuery(
    query: """
    {
      orders(query: "created_at:>=2024-01-01") {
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

            totalPriceSet { shopMoney { amount currencyCode } }
            currentTotalPriceSet { shopMoney { amount currencyCode } }
            currentSubtotalPriceSet { shopMoney { amount currencyCode } }
            currentTotalDiscountsSet { shopMoney { amount currencyCode } }
            currentTotalTaxSet { shopMoney { amount currencyCode } }
            currentShippingPriceSet { shopMoney { amount currencyCode } }

            shippingLines(first: 10) {
              edges {
                node {
                  title
                  originalPriceSet { shopMoney { amount } }
                  taxLines { title rate priceSet { shopMoney { amount } } }
                }
              }
            }

            discountCode
            discountCodes
            discountApplications(first: 10) {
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

            lineItems(first: 50) {
              edges {
                node {
                  id
                  title
                  sku
                  quantity
                  originalTotalSet { shopMoney { amount } }
                  discountedTotalSet { shopMoney { amount } }
                  discountAllocations {
                    allocatedAmountSet { shopMoney { amount } }
                  }
                  sellingPlanAllocation {
                    sellingPlan { id name }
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

            refunds {
              id
              createdAt
              note
              totalRefundedSet { shopMoney { amount } }
              refundLineItems(first: 50) {
                edges {
                  node {
                    lineItem { id }
                    quantity
                    subtotalSet { shopMoney { amount } }
                    restockType
                  }
                }
              }
              refundShippingLines(first: 10) {
                edges {
                  node {
                    subtotalAmountSet { shopMoney { amount } }
                  }
                }
              }
            }

            transactions(first: 10) {
              id
              kind
              status
              amountSet { shopMoney { amount } }
              fees { amount { amount currencyCode } type }
              gateway
            }

            customer {
              id
              email
              emailMarketingConsent { marketingState }
              tags
            }
          }
        }
      }
    }
    """
  ) {
    bulkOperation {
      id
      status
    }
    userErrors {
      field
      message
    }
  }
}
```

### A-2. Bulk Operation ステータス確認

```graphql
query {
  currentBulkOperation {
    id
    status
    errorCode
    objectCount
    fileSize
    url
    partialDataUrl
  }
}
```

---

## Appendix B: dbt マクロ例

### B-1. タイムゾーン変換（UTC→JST）

```sql
{% macro convert_timezone(column, from_tz, to_tz) %}
  CONVERT_TIMEZONE('{{ from_tz }}', '{{ to_tz }}', {{ column }})
{% endmacro %}
```

### B-2. 確定判定（SR07）

```sql
{% macro determine_confirmation(financial_status, fulfillment_status, cancelled_at, created_at) %}
  CASE
    WHEN {{ cancelled_at }} IS NOT NULL THEN FALSE
    WHEN {{ financial_status }} NOT IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED') THEN FALSE
    WHEN {{ fulfillment_status }} NOT IN ('FULFILLED', 'PARTIAL') THEN FALSE
    WHEN DATEDIFF(day, {{ created_at }}, CURRENT_DATE()) < 7 THEN FALSE
    ELSE TRUE
  END
{% endmacro %}
```

### B-3. 純売上計算（SR01）

```sql
{% macro calculate_net_sales(current_total, shipping_amount, include_shipping=false) %}
  {% if include_shipping %}
    {{ current_total }}
  {% else %}
    {{ current_total }} - COALESCE({{ shipping_amount }}, 0)
  {% endif %}
{% endmacro %}
```
