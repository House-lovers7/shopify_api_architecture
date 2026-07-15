# Shopify API × Medallion Architecture

Shopify APIを起点としたCDP/データ基盤（Medallionアーキテクチャ）

## アーキテクチャ概要

```
┌─────────────────────────────────────────────────────────────────┐
│                         Data Sources                            │
├─────────────────┬─────────────────┬─────────────────────────────┤
│  Shopify API    │   Webhooks      │   G-BASE/SAP (基幹)          │
│  (Bulk Ops)     │   (Real-time)   │   (Future)                  │
└────────┬────────┴────────┬────────┴──────────┬──────────────────┘
         │                 │                   │
         ▼                 ▼                   ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Bronze Layer (Raw)                         │
│  bronze_shopify_orders, bronze_shopify_refunds, etc.            │
│  • JSON as-is from API                                          │
│  • Append-only, immutable                                       │
└─────────────────────────────┬───────────────────────────────────┘
                              │ dbt
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Silver Layer (Business Rules)              │
│  silver_fact_orders, silver_fact_refunds, silver_dim_*          │
│  • SR01-SR09 business rules applied                             │
│  • Cleaned, validated, enriched                                 │
└─────────────────────────────┬───────────────────────────────────┘
                              │ dbt
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Gold Layer (Analytics)                     │
│  gold_daily_sales (G01), gold_monthly_brand_pl (G02), etc.      │
│  • Purpose-built for dashboards                                 │
│  • Pre-aggregated metrics                                       │
└─────────────────────────────────────────────────────────────────┘
```

## プロジェクト構成

```
shopify_api_architecture/
├── docs/                          # ドキュメント
│   └── implementation_plan.md     # 実装計画書
├── src/
│   └── shopify-client/            # TypeScript: Shopify API連携
│       ├── src/
│       │   ├── client.ts          # GraphQLクライアント
│       │   ├── bulk-operations/   # Bulk Operations実装
│       │   └── webhooks/          # Webhook処理
│       └── package.json
├── dbt/                           # Python/dbt: データ変換
│   ├── models/
│   │   ├── staging/               # Bronze → Staging
│   │   ├── intermediate/          # ビジネスルール適用
│   │   ├── silver/                # Silver Fact/Dim
│   │   └── gold/                  # Gold マート
│   ├── macros/                    # 共通マクロ
│   └── dbt_project.yml
└── infra/
    └── lambda/                    # AWS Lambda: Webhook受信
```

## 技術スタック

| レイヤー | 技術 |
|:--------|:-----|
| API連携 | TypeScript + @shopify/shopify-api |
| Webhook受信 | AWS Lambda (TypeScript) |
| DWH | Snowflake (メイン) + BigQuery (GA4連携) |
| データ変換 | dbt |

## ビジネスルール（Silver層）

| SR | ルール | 実装状況 |
|:---|:-------|:--------|
| SR01 | 総売上/純売上定義 | ✅ |
| SR02 | クーポン・値引き | 🚧 |
| SR03 | 送料・決済手数料 | 🚧 |
| SR04 | キャンセル判定 | ✅ |
| SR05 | 返品・返金 | 🚧 |
| SR06 | 定期/サブスク | ⏸️ (未導入のため後回し) |
| SR07 | 速報vs確定 | ✅ |
| SR08 | ブランド/商品マスタ | 🚧 |
| SR09 | 配信除外セグメント | ✅ |

## セットアップ

### 1. TypeScript クライアント

```bash
cd src/shopify-client
npm install
cp env.template .env
# .env を編集して認証情報を設定
npm run build
```

### 2. dbt プロジェクト

```bash
cd dbt
pip install dbt-snowflake dbt-bigquery
cp profiles.yml.example ~/.dbt/profiles.yml
# profiles.yml を編集してDWH接続情報を設定
dbt deps
dbt run
```

## 使用方法

### Bulk Operations で注文データを取得

```bash
cd src/shopify-client
npm run bulk:orders
```

### dbt でデータ変換

```bash
cd dbt
dbt run --select staging+  # staging以降を実行
dbt test                   # テスト実行
```

## 参考資料

- [実装計画書](./docs/implementation_plan.md)
- [Shopify GraphQL Admin API](https://shopify.dev/docs/api/admin-graphql)
- [dbt Documentation](https://docs.getdbt.com)

<!-- BEGIN GENERATED ENGINEERING HANDBOOK -->
## Engineering handbook

- [Start here](./docs/engineering/README.md)
- [Architecture / system diagram](./docs/engineering/02_architecture.md)
- [API](./docs/engineering/04_api.md) / [Data model](./docs/engineering/05_data_model.md) / [Screens](./docs/engineering/06_screen_design.md)
- Detected check: `npm run dev  # ts-node src/index.ts`, `npm run build  # tsc`, `npm run lint  # eslint src/**/*.ts`, `npm run test  # jest`
- Snapshot: API 0 / entity 0 / screen 0 / test files 97
- Data sources: persistent schema未検出
- Handoff gaps: 1 P0/P1 items — [details](./docs/engineering/00_one_pager.md#引継ぎ時の未解決ギャップ)

> Generated from the current checkout. Existing ADR/schema/runbook remains authoritative; production state is not asserted.
<!-- END GENERATED ENGINEERING HANDBOOK -->
