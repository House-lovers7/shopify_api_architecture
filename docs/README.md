# ドキュメント目次

> **Shopify API連携・定期購入データパイプライン**
> 最終更新: 2026年1月28日

---

## クイックリンク

| 目的 | ドキュメント |
|------|-------------|
| 初めて触る | [エンジニア引継ぎ](./engineer_handover.md) |
| API仕様を知りたい | [APIリファレンス](./api_reference.md) |
| カラム定義を確認 | [データ辞書](./data_dictionary.md) |
| 定期購入ロジックを理解 | [定期購入判定ロジック仕様](./subscription_logic.md) |
| テストを確認 | [テスト仕様書](./test_specifications.md) |
| 本番接続申請 | [本番API接続承認書](./production_api_access_approval.md) |
| 本番セットアップ | [本番環境セットアップ手順](./production_setup.md) |
| 運用手順 | [運用手順書](./operations_runbook.md) |
| 障害対応 | [トラブルシューティング](./troubleshooting_guide.md) |
| 品質監視 | [データ品質監視ガイド](./data_quality_monitoring.md) |

---

## ドキュメント一覧

### 1. [エンジニア引継ぎドキュメント](./engineer_handover.md)

**対象者**: 新規参画エンジニア

**内容**:
- プロジェクト概要・目的
- アーキテクチャ全体像
- ディレクトリ構造
- Shopify API仕様（概要）
- 定期購入判定ロジック（概要）
- dbtモデル構成
- テスト・運用手順
- トラブルシューティング

---

### 2. [APIリファレンス](./api_reference.md)

**対象者**: API実装担当者

**内容**:
- 認証方法
- Orders Bulk Query 詳細
- Selling Plan Groups Query
- Subscription Contracts Query
- 型定義一覧
- エラーハンドリング

---

### 3. [データ辞書](./data_dictionary.md)

**対象者**: データエンジニア、アナリスト

**内容**:
- レイヤー構成（Bronze→Staging→Intermediate→Silver）
- 全モデルのカラム定義
- データ型・Nullable
- 計算ロジック
- 命名規則

---

### 4. [定期購入判定ロジック仕様書](./subscription_logic.md)

**対象者**: ビジネスロジック担当者

**内容**:
- 判定フローチャート
- 条件表
- `priceAdjustments.position` の意味
- 注文レベル集計（order_subscription_type）
- エッジケース対応
- SQL/TypeScript実装コード

---

### 5. [テスト仕様書](./test_specifications.md)

**対象者**: QA担当者、開発者

**内容**:
- テストケース一覧（TC001-TC007）
- 入力データ・期待結果
- テストデータ構造
- 実行方法
- カバレッジ

---

### 6. [本番API接続承認書](./production_api_access_approval.md)

**対象者**: プロジェクト管理者、セキュリティ担当

**内容**:
- 接続目的・範囲
- セキュリティ対策
- リスク分析
- 承認フロー

---

### 7. [本番環境セットアップ手順](./production_setup.md)

**対象者**: インフラエンジニア、SRE

**内容**:
- Shopify App作成手順
- 環境変数・Secret Manager設定
- BigQuery/GCS設定
- 定期実行設定
- 監視設定

---

### 8. [運用手順書](./operations_runbook.md)

**対象者**: 運用担当者

**内容**:
- 日次/週次/月次運用タスク
- 障害対応フロー
- エスカレーションマトリクス
- 定期メンテナンス

---

### 9. [トラブルシューティングガイド](./troubleshooting_guide.md)

**対象者**: 開発者、運用担当者

**内容**:
- Shopify APIエラー対処
- BigQueryエラー対処
- dbtエラー対処
- データ品質問題対処

---

### 10. [データ品質監視ガイド](./data_quality_monitoring.md)

**対象者**: データエンジニア、アナリスト

**内容**:
- dbtテスト一覧
- 監視メトリクス
- アラート設定
- ダッシュボード設計

---

## ドキュメント構成図

```
docs/
├── README.md                           ← 現在のファイル（目次）
│
├── engineer_handover.md                ← 全体像・引継ぎ
│   │
│   ├─→ api_reference.md                ← API詳細
│   │
│   ├─→ data_dictionary.md              ← データ定義
│   │
│   ├─→ subscription_logic.md           ← ロジック仕様
│   │
│   └─→ test_specifications.md          ← テスト詳細
│
├── production_api_access_approval.md   ← 本番接続承認
│
├── production_setup.md                 ← 本番セットアップ手順
│
├── operations_runbook.md               ← 運用手順書
│
├── troubleshooting_guide.md            ← トラブルシューティング
│
└── data_quality_monitoring.md          ← データ品質監視
```

---

## 関連リソース

### コードベース

| 場所 | 内容 |
|------|------|
| `src/shopify-client/` | Shopify APIクライアント |
| `src/shopify-client/README.md` | クライアントのREADME |
| `dbt/models/` | dbtモデル |
| `dbt/tests/unit/` | dbtユニットテスト |

### 外部リンク

| リソース | URL |
|---------|-----|
| Shopify Admin GraphQL API | https://shopify.dev/docs/api/admin-graphql |
| SellingPlanAllocation | https://shopify.dev/docs/api/admin-graphql/latest/objects/SellingPlanAllocation |
| Bulk Operations | https://shopify.dev/docs/api/admin-graphql/latest/mutations/bulkOperationRunQuery |

---

## 更新履歴

| 日付 | 変更内容 |
|------|---------|
| 2026-01-28 | 初版作成 |

---

## 問い合わせ先

| 担当 | 連絡先 |
|------|--------|
| データエンジニアリング | (担当部署へお問い合わせください) |
| Shopifyストア管理者 | (担当部署へお問い合わせください) |
