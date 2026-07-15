<!-- generated-by: scripts/generate_engineering_docs.py -->
# Shopify API × Medallion Architecture — 実装トレーサビリティ

> 生成日: 2026-07-15 / 対象: `shopify_architecture_reference` / 確度: [高]
> 実装・manifest・既存資料の静的棚卸しに基づく。外部サービスの稼働状態と本番構成は未検証。

## 根拠台帳

| 種別 | Path | 状態 |
|---|---|---|
| manifest | `src/shopify-client/package.json` | 静的確認済み |
| package/source | `src/shopify-client/package.json` | 静的確認済み |
| package/source | `src` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/tests/assert_get_query_results_as_dict_objects_equal.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/tests/generic/expect_table_columns_to_match_set.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/tests/jinja_helpers/test_slugify.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/tests/jinja_helpers/assert_pretty_output_msg_is_string.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/tests/jinja_helpers/assert_pretty_time_is_string.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/tests/sql/test_get_single_value_multiple_rows.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/tests/sql/test_get_column_values_use_default.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/datetime/test_date_spine.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/web/test_url_path.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/web/test_url_host.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/web/test_urls.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/geo/test_haversine_distance_km.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/geo/test_haversine_distance_mi.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/generic_tests/test_equal_rowcount.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/generic_tests/test_fewer_rows_than.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/generic_tests/test_equal_column_subset.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_union_no_source_column.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_union_where.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_unpivot.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_pivot_apostrophe.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_pivot.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_groupby.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_not_empty_string_passing.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_safe_add.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_get_column_values.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_get_single_value.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_unpivot_bool.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_star_uppercase.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_get_column_values_where.sql` | 静的確認済み |
| test | `dbt/dbt_packages/dbt_utils/integration_tests/models/sql/test_union_exclude_base_uppercase.sql` | 静的確認済み |
| quality/CI | `dbt/dbt_packages/dbt_utils/pytest.ini` | 静的確認済み |
| quality/CI | `dbt/dbt_packages/dbt_utils/Makefile` | 静的確認済み |
| quality/CI | `dbt/dbt_packages/codegen/Makefile` | 静的確認済み |
| quality/CI | `.github/workflows/dbt.yml` | 静的確認済み |
| quality/CI | `.github/workflows/ci.yml` | 静的確認済み |
| quality/CI | `src/shopify-client/tsconfig.json` | 静的確認済み |
| quality/CI | `src/shopify-client/.eslintrc.json` | 静的確認済み |
| existing docs | `README.md` | 静的確認済み |
| existing docs | `architecture.drawio` | 静的確認済み |
| existing docs | `dbt/dbt_packages/dbt_utils/README.md` | 静的確認済み |
| existing docs | `dbt/dbt_packages/dbt_utils/integration_tests/README.md` | 静的確認済み |
| existing docs | `dbt/dbt_packages/dbt_utils/docs/decisions/adr-0001-decision-record-format.md` | 静的確認済み |
| existing docs | `dbt/dbt_packages/dbt_utils/docs/decisions/README.md` | 静的確認済み |
| existing docs | `dbt/dbt_packages/dbt_utils/docs/decisions/adr-0000-documenting-architecture-decisions.md` | 静的確認済み |
| existing docs | `dbt/dbt_packages/dbt_utils/docs/decisions/adr-0002-cross-database-utils.md` | 静的確認済み |
| existing docs | `dbt/dbt_packages/codegen/README.md` | 静的確認済み |
| existing docs | `dbt/dbt_packages/codegen/integration_tests/README.md` | 静的確認済み |
| existing docs | `docs/data_dictionary.md` | 静的確認済み |
| existing docs | `docs/subscription_data_specification.md` | 静的確認済み |
| existing docs | `docs/engineer_handover.md` | 静的確認済み |
| existing docs | `docs/api_reference.md` | 静的確認済み |
| existing docs | `docs/subscription_logic.md` | 静的確認済み |
| existing docs | `docs/production_api_access_approval.md` | 静的確認済み |
| existing docs | `docs/README.md` | 静的確認済み |
| existing docs | `docs/operations_runbook.md` | 静的確認済み |
| existing docs | `docs/test_specifications.md` | 静的確認済み |
| existing docs | `docs/production_setup.md` | 静的確認済み |
| existing docs | `docs/troubleshooting_guide.md` | 静的確認済み |
| existing docs | `docs/implementation_plan.md` | 静的確認済み |
| existing docs | `docs/data_quality_monitoring.md` | 静的確認済み |
| existing docs | `src/shopify-client/README.md` | 静的確認済み |

## 検出した検証command

- **dev**: `npm run dev  # ts-node src/index.ts`
- **build**: `npm run build  # tsc`
- **lint**: `npm run lint  # eslint src/**/*.ts`
- **test**: `npm run test  # jest`

## 設定契約（名前のみ）

- `SHOPIFY_SHOP_DOMAIN` — `src/shopify-client/scripts/create-test-order.ts`
- `SHOPIFY_ACCESS_TOKEN` — `src/shopify-client/scripts/create-test-order.ts`
- `SHOPIFY_API_VERSION` — `src/shopify-client/scripts/create-test-order.ts`
- `SHOPIFY_SHOP_DOMAIN` — `src/shopify-client/scripts/test-subscription-api.ts`
- `SHOPIFY_ACCESS_TOKEN` — `src/shopify-client/scripts/test-subscription-api.ts`
- `SHOPIFY_API_VERSION` — `src/shopify-client/scripts/test-subscription-api.ts`
- `LOG_LEVEL` — `src/shopify-client/src/logger.ts`
- `SHOPIFY_SHOP_DOMAIN` — `src/shopify-client/src/config.ts`
- `SHOPIFY_ACCESS_TOKEN` — `src/shopify-client/src/config.ts`
- `SHOPIFY_API_VERSION` — `src/shopify-client/src/config.ts`
- `SHOPIFY_API_SECRET_KEY` — `src/shopify-client/src/config.ts`
- `SHOPIFY_LOG_LEVEL` — `src/shopify-client/src/config.ts`

値、credential、顧客データは収集していない。設定のrequired/optional、format、取得元は各entrypointとruntimeで確認する。

## 既存文書との関係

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

既存ADR・公式schema・運用runbookがある場合はそれらを正典とし、generated docsは発見用索引として扱う。矛盾を見つけたら実装・正式文書・生成器のどれを直すかをreviewで決める。

## 未確認事項

- 動的route/schema/plugin、external gateway、mobile native設定。
- secret manager、provider console、production runtimeの値と適用version。
- migration適用状態、SLO実績、実データ量、owner/on-call。

## 更新ルール

- route/schema/screen/runtime構成を変更した差分では、対応する文書を同時更新する。
- 生成し直す前に手書き文書を正典へ昇格するか、生成対象外へ分離する。
- このディレクトリの `generated-by` marker付きファイルは本スクリプトで再生成できる。
