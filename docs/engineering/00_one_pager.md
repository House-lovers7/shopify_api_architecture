<!-- generated-by: scripts/generate_engineering_docs.py -->
# Shopify API × Medallion Architecture — One Pager / オンボーディング概要

> 生成日: 2026-07-15 / 対象: `shopify_architecture_reference` / 確度: [高]
> 実装・manifest・既存資料の静的棚卸しに基づく。外部サービスの稼働状態と本番構成は未検証。

## コンセプト

Shopify APIを起点としたCDP/データ基盤（Medallionアーキテクチャ） / アーキテクチャ概要

## 誰の何を解くか

- 対象領域: EC/コマース/価格監視
- 想定利用者: EC運営者/小売/購買者
- 価値仮説: 商品/価格/在庫/嗜好データを扱い、発見・比較・購買導線・販促へつなぐコマース処理。

## 現在地

| 項目 | 観測結果 |
|---|---|
| 技術スタック | TypeScript, Node.js |
| API | 0 endpoint signal |
| データモデル | 0 unique entity signal |
| 画面 | 0 route/screen signal |
| 実行基盤 | Docker Compose (`dbt/dbt_packages/dbt_utils/docker-compose.yml`), Compose service `postgres` (`dbt/dbt_packages/dbt_utils/docker-compose.yml`), Docker Compose (`dbt/dbt_packages/codegen/docker-compose.yml`), Compose service `postgres` (`dbt/dbt_packages/codegen/docker-compose.yml`), config (`.github/workflows/ci.yml`), config (`.github/workflows/dbt.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/ci.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/stale.yml`), config (`dbt/dbt_packages/codegen/.github/workflows/triage-labels.yml`), config (`dbt/dbt_packages/dbt_utils/.github/workflows/ci.yml`), config (`dbt/dbt_packages/dbt_utils/.github/workflows/create-table-of-contents.yml`), config (`dbt/dbt_packages/dbt_utils/.github/workflows/stale.yml`), config (`dbt/dbt_packages/dbt_utils/.github/workflows/triage-labels.yml`) |
| package / module | 2 component signal |
| tests | 97 file signal |

## ソースマップ

| Component | Path | 責務 |
|---|---|---|
| `shopify-client` | `src/shopify-client` | 中核実装。詳細は配下moduleを参照 |
| `src` | `src` | 中核実装。詳細は配下moduleを参照 |

## 最初に使うコマンド

| 目的 | Command |
|---|---|
| `dev` | `npm run dev  # ts-node src/index.ts` |
| `build` | `npm run build  # tsc` |
| `lint` | `npm run lint  # eslint src/**/*.ts` |
| `test` | `npm run test  # jest` |

## 変更箇所の入口

| 変更対象 | 最初に読むpath | 同時に確認するもの |
|---|---|---|
| 実行・配備 | `dbt/dbt_packages/dbt_utils/docker-compose.yml` | 環境変数、service依存、rollback |
| 回帰検査 | `dbt/dbt_packages/dbt_utils/integration_tests/tests/assert_get_query_results_as_dict_objects_equal.sql` | 変更対象に近いtestと全体check |

## 引継ぎ時の未解決ギャップ

| Priority | Requirement | 状態・理由 | Evidence |
|---|---|---|---|
| P1 | `entrypoints` | partial: entrypoint候補はあるが、利用形態・process・責務を実装pathに結び付けた説明が不足。 | `infra/lambda/webhook-receiver/index.ts` |

## スコープ境界

- [高] productionの稼働、外部provider設定、secret値は未確認。
- [高] API・DB・画面が未検出の場合は推測せず、実装入口の追加を課題として残す。
- [中] 初回変更前に `07_traceability.md` の根拠と未確認事項を確認する。
