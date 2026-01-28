# 運用手順書（Operations Runbook）

> 最終更新: 2026-01-28

---

## 1. 日次運用タスク

### 1.1 データ同期確認（毎朝 9:00）

**目的**: 前日分のデータが正常に取得・変換されていることを確認

**手順**:

```bash
# 1. BigQueryで最新データ確認
bq query --use_legacy_sql=false '
SELECT
  MAX(order_date_jst) AS latest_order_date,
  COUNT(*) AS order_count_today
FROM `PROJECT.shopify_analytics.silver_fact_orders`
WHERE order_date_jst = DATE_SUB(CURRENT_DATE("Asia/Tokyo"), INTERVAL 1 DAY)
'

# 2. 期待値: 前日の注文が存在すること
# 注文がゼロの場合は異常（休業日を除く）
```

**確認項目**:

| 項目 | 正常値 | 異常時アクション |
|------|--------|-----------------|
| latest_order_date | 前日 | データ同期ジョブ確認 |
| order_count_today | > 0 | Bulk Operation ログ確認 |

### 1.2 dbtモデル実行確認

**手順**:

```bash
# Cloud Functions ログ確認
gcloud functions logs read dbt-run --limit=20 --format="table(timestamp,textPayload)"

# または dbt Cloud の場合
# dbt Cloud UI → Jobs → 最新実行を確認
```

**確認項目**:

| 項目 | 正常値 | 異常時アクション |
|------|--------|-----------------|
| 実行ステータス | Success | エラーログ確認 |
| テスト結果 | All passed | 失敗テスト調査 |
| 実行時間 | < 30分 | パフォーマンス調査 |

---

## 2. 週次運用タスク

### 2.1 フルリフレッシュ（毎週日曜 3:00 AM JST）

**目的**: 全データの再取得・再計算でデータ整合性を担保

**手順（自動実行）**:

1. Bulk Operation で全注文データ取得（過去1年分）
2. Bronze層に書き込み
3. `dbt run --full-refresh` 実行
4. `dbt test` 実行

**手動実行が必要な場合**:

```bash
# 1. Bulk Operation 実行
cd src/shopify-client
npm run bulk:full-refresh

# 2. dbt フルリフレッシュ
cd dbt
dbt run --full-refresh --target prod
dbt test --target prod
```

### 2.2 データ品質レポート確認

**手順**:

```sql
-- 週次データ品質サマリー
SELECT
  DATE_TRUNC(order_date_jst, WEEK) AS week_start,
  COUNT(*) AS total_orders,
  COUNTIF(is_cancelled) AS cancelled_orders,
  COUNTIF(order_subscription_type != 'one_time_only') AS subscription_orders,
  SUM(net_product_sales) AS total_revenue
FROM `PROJECT.shopify_analytics.silver_fact_orders`
WHERE order_date_jst >= DATE_SUB(CURRENT_DATE(), INTERVAL 4 WEEK)
GROUP BY 1
ORDER BY 1 DESC
```

---

## 3. 月次運用タスク

### 3.1 月次クローズ処理

**実行日**: 毎月2日（前月分確定）

**手順**:

```bash
# 1. 前月データの完全性確認
bq query --use_legacy_sql=false '
SELECT
  FORMAT_DATE("%Y-%m", order_date_jst) AS month,
  COUNT(*) AS order_count,
  SUM(net_product_sales) AS revenue
FROM `PROJECT.shopify_analytics.silver_fact_orders`
WHERE order_date_jst >= DATE_TRUNC(DATE_SUB(CURRENT_DATE(), INTERVAL 1 MONTH), MONTH)
  AND order_date_jst < DATE_TRUNC(CURRENT_DATE(), MONTH)
GROUP BY 1
'

# 2. 公式売上レポート生成
bq query --use_legacy_sql=false '
SELECT * FROM `PROJECT.shopify_analytics.gold_daily_sales_official`
WHERE report_date >= DATE_TRUNC(DATE_SUB(CURRENT_DATE(), INTERVAL 1 MONTH), MONTH)
  AND report_date < DATE_TRUNC(CURRENT_DATE(), MONTH)
ORDER BY report_date
'
```

### 3.2 API使用量確認

**手順**:

Shopify Admin → Settings → Plan → API usage を確認

**確認項目**:

| 項目 | 閾値 | アクション |
|------|------|-----------|
| API call usage | < 80% | 正常 |
| API call usage | 80-95% | 監視強化 |
| API call usage | > 95% | プラン見直し検討 |

---

## 4. 障害対応フロー

### 4.1 データ同期失敗

```
[検知] Cloud Monitoring アラート
    ↓
[初動] ログ確認（5分以内）
    ↓
[判断] 原因特定
    ├── Shopify API エラー → 4.1.1
    ├── GCP エラー → 4.1.2
    └── dbt エラー → 4.1.3
```

#### 4.1.1 Shopify API エラー

| エラー | 原因 | 対処 |
|--------|------|------|
| 401 Unauthorized | トークン失効 | トークン再発行 |
| 429 Too Many Requests | レート制限 | 待機後リトライ |
| 500 Internal Server Error | Shopify障害 | Shopify Status 確認、待機 |

**復旧手順**:

```bash
# 1. エラー詳細確認
gcloud functions logs read shopify-sync --limit=50

# 2. 手動リトライ
npm run bulk:retry

# 3. 成功確認
npm run bulk:status
```

#### 4.1.2 GCP エラー

| エラー | 原因 | 対処 |
|--------|------|------|
| BigQuery quota exceeded | クォータ超過 | クォータ引き上げ申請 |
| Permission denied | 権限不足 | IAM 確認 |
| Network error | ネットワーク障害 | GCP Status 確認 |

#### 4.1.3 dbt エラー

| エラー | 原因 | 対処 |
|--------|------|------|
| Compilation Error | SQL構文エラー | モデル修正 |
| Test Failure | データ品質問題 | 原因データ調査 |
| Runtime Error | BigQuery エラー | クエリ最適化 |

**復旧手順**:

```bash
# 1. エラー詳細確認
cd dbt
dbt run --target prod 2>&1 | tee dbt_error.log

# 2. 特定モデルのみ再実行
dbt run --select model_name --target prod

# 3. テスト再実行
dbt test --target prod
```

### 4.2 データ不整合検出

**検知**: dbt test 失敗、または手動確認で不整合発覚

**対応フロー**:

```
[検知] dbt test 失敗
    ↓
[調査] 不整合データ特定
    ↓
[判断] 影響範囲確認
    ├── 軽微（数件） → 手動修正
    └── 重大（多数） → フルリフレッシュ
    ↓
[復旧] データ修正
    ↓
[確認] dbt test 再実行
    ↓
[報告] インシデントレポート作成
```

---

## 5. 定期メンテナンス

### 5.1 依存パッケージ更新（月1回）

```bash
# TypeScript
cd src/shopify-client
npm outdated
npm update

# dbt
cd dbt
pip list --outdated
pip install --upgrade dbt-core dbt-bigquery
```

### 5.2 ログローテーション

Cloud Logging の保持期間設定:

| ログタイプ | 保持期間 |
|-----------|---------|
| アプリケーションログ | 30日 |
| 監査ログ | 365日 |
| エラーログ | 90日 |

### 5.3 バックアップ確認

BigQuery データセットのスナップショット:

```bash
# 手動スナップショット作成
bq cp \
  PROJECT:shopify_analytics.silver_fact_orders \
  PROJECT:shopify_backup.silver_fact_orders_$(date +%Y%m%d)
```

---

## 6. エスカレーションマトリクス

| 重要度 | 条件 | 初動対応者 | エスカレーション先 | 対応時間 |
|--------|------|-----------|------------------|---------|
| Critical | データ同期24時間以上停止 | 当番エンジニア | チームリード → マネージャー | 1時間以内 |
| High | データ同期失敗（リトライ失敗） | 当番エンジニア | チームリード | 4時間以内 |
| Medium | dbt test 失敗 | 当番エンジニア | - | 翌営業日 |
| Low | 警告アラート | - | - | 週次確認 |

---

## 7. 連絡先

| 担当 | 連絡先 | 備考 |
|------|--------|------|
| データエンジニアリング当番 | [Slack/電話] | 平日 9:00-18:00 |
| インフラ緊急 | [PagerDuty] | 24/365 |
| Shopifyストア管理 | [メール] | 営業時間内 |

---

## 更新履歴

| 日付 | 変更内容 | 担当者 |
|------|---------|--------|
| 2026-01-28 | 初版作成 | - |
