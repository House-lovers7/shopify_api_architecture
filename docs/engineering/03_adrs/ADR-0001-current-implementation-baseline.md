<!-- generated-by: scripts/generate_engineering_docs.py -->
# Shopify API × Medallion Architecture — ADR-0001 現行アーキテクチャ選択

> 生成日: 2026-07-15 / 対象: `shopify_architecture_reference` / 確度: [高]
> 実装・manifest・既存資料の静的棚卸しに基づく。外部サービスの稼働状態と本番構成は未検証。

## Status

Observed / Accepted as current implementation baseline — 2026-07-15

## Context

`shopify_architecture_reference` の後発担当者が、現行コードに埋め込まれた選択を暗黙知のまま変更しないよう、観測できる選択と境界を記録する。当時の会議・採用理由が既存ADRにない項目は「Observed」として扱う。

## Decision

| Decision area | Current decision | Evidence |
|---|---|---|
| Runtime / framework | TypeScript, Node.js | `src/shopify-client/package.json` |
| Code boundary | shopify-client | `package/source layout` |
| Data boundary | 永続schemaをこのcheckoutでは採用していない、または外部管理 | `schema/migration未検出` |
| Integration boundary | LINE | `dependency/config filename signal` |
| Quality gate | 97 test files / 7 quality configs | `dbt/dbt_packages/dbt_utils/pytest.ini, dbt/dbt_packages/dbt_utils/Makefile, dbt/dbt_packages/codegen/Makefile, .github/workflows/dbt.yml, .github/workflows/ci.yml, src/shopify-client/tsconfig.json` |

- 上表を次の設計変更までのbaselineとする。
- 既存ADRがある場合はそちらを優先し、このADRは索引・現況記録として扱う。
- framework、schema、配備単位、外部providerを変更する際は新しいADRで代替案と移行・rollbackを記録する。

## Consequences

- 変更影響: `src` の境界を跨ぐ変更はAPI/data/UI文書を同時更新する。
- 運用影響: `Docker Compose (`dbt/dbt_packages/dbt_utils/docker-compose.yml`), Compose service `postgres` (`dbt/dbt_packages/dbt_utils/docker-compose.yml`), Docker Compose (`dbt/dbt_packages/codegen/docker-compose.yml`), Compose service `postgres` (`dbt/dbt_packages/codegen/docker-compose.yml`), config (`.github/workflows/ci.yml`), config (`.github/workflows/dbt.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/ci.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/stale.yml`)` の変更は検証とrollback確認が必要。
- 未確認: production設定、動的route、外部console、secret値、当初の比較検討理由。

## Evidence

- `src/shopify-client/package.json`
- `dbt/dbt_packages/dbt_utils/docker-compose.yml`
- `dbt/dbt_packages/codegen/docker-compose.yml`
