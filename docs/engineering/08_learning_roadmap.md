<!-- generated-by: scripts/generate_engineering_docs.py -->
# Shopify API × Medallion Architecture — 学習・保守ロードマップ

> 生成日: 2026-07-15 / 対象: `shopify_architecture_reference` / 確度: [高]
> 実装・manifest・既存資料の静的棚卸しに基づく。外部サービスの稼働状態と本番構成は未検証。

## Day 1: 起動と全体像

1. install候補: `npm ci`
2. 最初の実行/検査: `npm run dev  # ts-node src/index.ts`
3. `src/shopify-client` を読み、中核実装。詳細は配下moduleを参照の境界を確認
4. `src` を読み、中核実装。詳細は配下moduleを参照の境界を確認

## Day 2–3: 主要契約

- APIがない/未検出であることを確認
- 永続化方式がfile/memory/external/なしのどれかを確定
- CLI/API/docs入口の成功・失敗フィードバックを確認
- external/config: LINE / SHOPIFY_SHOP_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION, SHOPIFY_SHOP_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION, LOG_LEVEL, SHOPIFY_SHOP_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION, SHOPIFY_API_SECRET_KEY, SHOPIFY_LOG_LEVEL

## 最初の変更前

- 変更対象に最も近いtest: `dbt/dbt_packages/dbt_utils/integration_tests/tests/assert_get_query_results_as_dict_objects_equal.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/generic/expect_table_columns_to_match_set.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/jinja_helpers/test_slugify.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/jinja_helpers/assert_pretty_output_msg_is_string.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/jinja_helpers/assert_pretty_time_is_string.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/sql/test_get_single_value_multiple_rows.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/sql/test_get_column_values_use_default.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/datetime/test_date_spine.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/web/test_url_path.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/web/test_url_host.sql`
- 既存ADR/docs: `README.md`, `architecture.drawio`, `dbt/dbt_packages/dbt_utils/README.md`, `dbt/dbt_packages/dbt_utils/integration_tests/README.md`, `dbt/dbt_packages/dbt_utils/docs/decisions/adr-0001-decision-record-format.md`, `dbt/dbt_packages/dbt_utils/docs/decisions/README.md`, `dbt/dbt_packages/dbt_utils/docs/decisions/adr-0000-documenting-architecture-decisions.md`, `dbt/dbt_packages/dbt_utils/docs/decisions/adr-0002-cross-database-utils.md`, `dbt/dbt_packages/codegen/README.md`, `dbt/dbt_packages/codegen/integration_tests/README.md`, `docs/data_dictionary.md`, `docs/subscription_data_specification.md`
- runtime: Docker Compose (`dbt/dbt_packages/dbt_utils/docker-compose.yml`), Compose service `postgres` (`dbt/dbt_packages/dbt_utils/docker-compose.yml`), Docker Compose (`dbt/dbt_packages/codegen/docker-compose.yml`), Compose service `postgres` (`dbt/dbt_packages/codegen/docker-compose.yml`), config (`.github/workflows/ci.yml`), config (`.github/workflows/dbt.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/ci.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/stale.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/triage-labels.yml`), config (`dbt/dbt_packages/dbt_utils/.github/workflows/ci.yml`)
- `07_traceability.md` の未確認事項をcloseまたはrisk acceptしてから変更する。

## Doneの定義

- build/type/lint/testのうち存在するgateが通る。
- API/data/UI/runtimeの変更に対応する文書とADRを更新する。
- rollback、秘密情報、外部送信、production影響をreviewで明示する。
