<!-- generated-by: scripts/generate_engineering_docs.py -->
# Shopify API × Medallion Architecture — 非機能要件・SLO/SLI

> 生成日: 2026-07-15 / 対象: `shopify_architecture_reference` / 確度: [高]
> 実装・manifest・既存資料の静的棚卸しに基づく。外部サービスの稼働状態と本番構成は未検証。

## 現在コード化されている品質ゲート

| Gate | Command | 根拠 |
|---|---|---|
| dev | `npm run dev  # ts-node src/index.ts` | manifest script |
| build | `npm run build  # tsc` | manifest script |
| lint | `npm run lint  # eslint src/**/*.ts` | manifest script |
| test | `npm run test  # jest` | manifest script |

- test files: 97（`dbt/dbt_packages/dbt_utils/integration_tests/tests/assert_get_query_results_as_dict_objects_equal.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/generic/expect_table_columns_to_match_set.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/jinja_helpers/test_slugify.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/jinja_helpers/assert_pretty_output_msg_is_string.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/jinja_helpers/assert_pretty_time_is_string.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/sql/test_get_single_value_multiple_rows.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/tests/sql/test_get_column_values_use_default.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/datetime/test_date_spine.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/web/test_url_path.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/web/test_url_host.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/web/test_urls.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/geo/test_haversine_distance_km.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/geo/test_haversine_distance_mi.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/generic_tests/test_equal_rowcount.sql`, `dbt/dbt_packages/dbt_utils/integration_tests/models/generic_tests/test_fewer_rows_than.sql`）
- quality/CI config: `dbt/dbt_packages/dbt_utils/pytest.ini`, `dbt/dbt_packages/dbt_utils/Makefile`, `dbt/dbt_packages/codegen/Makefile`, `.github/workflows/dbt.yml`, `.github/workflows/ci.yml`, `src/shopify-client/tsconfig.json`, `src/shopify-client/.eslintrc.json`
- security/resilience signal: auth/session (`dbt/tests/assert_transaction_fee_consistency.sql`), auth/session (`dbt/models/intermediate/int_transactions.sql`), auth/session (`src/shopify-client/src/client.ts`), rate-limit (`src/shopify-client/src/client.ts`), resilience (`src/shopify-client/src/client.ts`), auth/session (`src/shopify-client/src/types/order.ts`)

## 計測すべきSLI

| Boundary | SLI | 最初の計測根拠 |
|---|---|---|
| Artifact | build/validation成功と成果物再現性 | `src/shopify-client/package.json` |

## SLOの状態

[高] 合意済みSLO数値はrepository内の実装・資料から確認できていない。任意の99%や2秒を現在要件として記載しない。利用者、運用時間帯、障害コスト、予算を確認してから、上記SLIごとにtarget/window/error budgetを決める。

## 運用境界

- runtime/config: Docker Compose (`dbt/dbt_packages/dbt_utils/docker-compose.yml`), Compose service `postgres` (`dbt/dbt_packages/dbt_utils/docker-compose.yml`), Docker Compose (`dbt/dbt_packages/codegen/docker-compose.yml`), Compose service `postgres` (`dbt/dbt_packages/codegen/docker-compose.yml`), config (`.github/workflows/ci.yml`), config (`.github/workflows/dbt.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/ci.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/stale.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/triage-labels.yml`), config (`dbt/dbt_packages/dbt_utils/.github/workflows/ci.yml`), config (`dbt/dbt_packages/dbt_utils/.github/workflows/create-table-of-contents.yml`), config (`dbt/dbt_packages/dbt_utils/.github/workflows/stale.yml`), config (`dbt/dbt_packages/dbt_utils/.github/workflows/triage-labels.yml`)
- required config names: SHOPIFY_SHOP_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION, SHOPIFY_SHOP_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION, LOG_LEVEL, SHOPIFY_SHOP_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION, SHOPIFY_API_SECRET_KEY, SHOPIFY_LOG_LEVEL
- 外部integration: LINE
- rollbackはcode、schema、generated artifact、provider設定を分ける。production操作は人間承認後に行う。
