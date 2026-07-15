<!-- generated-by: scripts/generate_engineering_docs.py -->
# Shopify API × Medallion Architecture — アーキテクチャ・システム構成

> 生成日: 2026-07-15 / 対象: `shopify_architecture_reference` / 確度: [高]
> 実装・manifest・既存資料の静的棚卸しに基づく。外部サービスの稼働状態と本番構成は未検証。

## 論理アーキテクチャ

```mermaid
flowchart LR
    User["利用者 / Operator"]
    User --> System["Project boundary"]
    System --> C1_shopify_client["shopify-client\nsrc/shopify-client"]
    System --> C2_src["src\nsrc"]
    System -.-> E1["LINE"]
    Tests["Tests: 97 files"] -. verifies .-> System
```

## 配備・実行構成

```mermaid
flowchart TB
    Source["Source + manifests"] --> Build["Build / validation"]
    Build --> S1["postgres\ndbt/dbt_packages/dbt_utils/docker-compose.yml"]
    Build --> S2["postgres\ndbt/dbt_packages/codegen/docker-compose.yml"]
    Gate["Human approval: deploy / migration / external send"] -. controls .-> Build
```

## コンポーネント責務

| Component | Path | 責務 |
|---|---|---|
| `shopify-client` | `src/shopify-client` | 中核実装。詳細は配下moduleを参照 |
| `src` | `src` | 中核実装。詳細は配下moduleを参照 |

### 検出したruntime / service

- `Docker Compose (`dbt/dbt_packages/dbt_utils/docker-compose.yml`)`
- `Compose service `postgres` (`dbt/dbt_packages/dbt_utils/docker-compose.yml`)`
- `Docker Compose (`dbt/dbt_packages/codegen/docker-compose.yml`)`
- `Compose service `postgres` (`dbt/dbt_packages/codegen/docker-compose.yml`)`
- `config (`.github/workflows/ci.yml`)`
- `config (`.github/workflows/dbt.yml`)`
- `config (`dbt/dbt_packages/codegen/.github/workflows/ci.yml`)`
- `config (`dbt/dbt_packages/codegen/.github/workflows/stale.yml`)`
- `config (`dbt/dbt_packages/codegen/.github/workflows/triage-labels.yml`)`
- `config (`dbt/dbt_packages/dbt_utils/.github/workflows/ci.yml`)`
- `config (`dbt/dbt_packages/dbt_utils/.github/workflows/create-table-of-contents.yml`)`
- `config (`dbt/dbt_packages/dbt_utils/.github/workflows/stale.yml`)`
- `config (`dbt/dbt_packages/dbt_utils/.github/workflows/triage-labels.yml`)`

## 実装境界

- UI/入口: UI route未検出
- API: API route未検出
- Data: 永続schema未検出
- External: LINE

## セキュリティ境界

- 認証・回復性の実装シグナル: auth/session (`dbt/tests/assert_transaction_fee_consistency.sql`), auth/session (`dbt/models/intermediate/int_transactions.sql`), auth/session (`src/shopify-client/src/client.ts`), rate-limit (`src/shopify-client/src/client.ts`), resilience (`src/shopify-client/src/client.ts`), auth/session (`src/shopify-client/src/types/order.ts`)
- 設定名: SHOPIFY_SHOP_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION, SHOPIFY_SHOP_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION, LOG_LEVEL, SHOPIFY_SHOP_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION, SHOPIFY_API_SECRET_KEY, SHOPIFY_LOG_LEVEL（値は収集していない）
- deploy、migration、外部送信、課金はHuman Approval Gate対象。
