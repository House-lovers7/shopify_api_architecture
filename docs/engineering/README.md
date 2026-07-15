<!-- generated-by: scripts/generate_engineering_docs.py -->
# Shopify API × Medallion Architecture — Engineering Handbook / Start Here

> 生成日: 2026-07-15 / 対象: `shopify_architecture_reference` / 確度: [高]
> 実装・manifest・既存資料の静的棚卸しに基づく。外部サービスの稼働状態と本番構成は未検証。

## 60分で把握する

1. コンセプト: Shopify APIを起点としたCDP/データ基盤（Medallionアーキテクチャ） / アーキテクチャ概要
2. classification: `template` / stack: TypeScript ^5.3.0, Node.js
3. install: `npm ci`
4. run/check: `npm run dev  # ts-node src/index.ts`, `npm run build  # tsc`, `npm run lint  # eslint src/**/*.ts`, `npm run test  # jest`
5. entrypoint: entrypoint未検出

## 実装スナップショット

| 項目 | 現在値 | 最初に読むpath |
|---|---:|---|
| package/component | 2 | `src/shopify-client` |
| API | 0 | 未検出 |
| entity | 0 | 未検出 |
| screen/entry UI | 0 | 未検出 |
| test files | 97 | `dbt/dbt_packages/dbt_utils/integration_tests/tests/assert_get_query_results_as_dict_objects_equal.sql` |

## 最初に確認する既存の正典候補

- `README.md`
- `architecture.drawio`
- `dbt/dbt_packages/dbt_utils/README.md`
- `dbt/dbt_packages/dbt_utils/integration_tests/README.md`
- `dbt/dbt_packages/dbt_utils/docs/decisions/adr-0001-decision-record-format.md`
- `dbt/dbt_packages/dbt_utils/docs/decisions/README.md`
- `dbt/dbt_packages/dbt_utils/docs/decisions/adr-0000-documenting-architecture-decisions.md`
- `dbt/dbt_packages/dbt_utils/docs/decisions/adr-0002-cross-database-utils.md`
- `dbt/dbt_packages/codegen/README.md`
- `dbt/dbt_packages/codegen/integration_tests/README.md`
- `docs/data_dictionary.md`
- `docs/subscription_data_specification.md`
- `docs/engineer_handover.md`
- `docs/api_reference.md`
- `docs/subscription_logic.md`
- `docs/production_api_access_approval.md`
- `docs/README.md`
- `docs/operations_runbook.md`
- `docs/test_specifications.md`
- `docs/production_setup.md`
- `docs/troubleshooting_guide.md`
- `docs/implementation_plan.md`
- `docs/data_quality_monitoring.md`
- `src/shopify-client/README.md`

既存ADR、OpenAPI、schema、運用runbookがある場合は、下記generated docsより先に読む。

## 引継ぎblocking / partial

| Priority | Requirement | 状態・理由 | Evidence |
|---|---|---|---|
| P1 | `entrypoints` | partial: entrypoint候補はあるが、利用形態・process・責務を実装pathに結び付けた説明が不足。 | `infra/lambda/webhook-receiver/index.ts` |

## 読む順番

1. [One Pager](./00_one_pager.md)
2. [技術スタック比較](./01_stack_comparison.md)
3. [アーキテクチャ・システム構成](./02_architecture.md)
4. [ADR](./03_adrs/ADR-0001-current-implementation-baseline.md)
5. [API定義](./04_api.md)
6. [データモデル・ER図](./05_data_model.md)
7. [非機能要件・SLO/SLI](./05_nfr_slo.md)
8. [画面設計](./06_screen_design.md)
9. [P50/P90見積り](./06_estimation.md)
10. [実装トレーサビリティ](./07_traceability.md)
11. [学習・保守ロードマップ](./08_learning_roadmap.md)

## 使い方

- generated docsは実装発見用handbook。既存ADR、OpenAPI、schema、runbookがある場合は既存正典を優先する。
- path・数・versionは静的検出した事実。目的やpath由来の責務は `[中]` の推定を含む。
- production、external console、secret値、migration適用状態は未確認。
