# 本番環境セットアップ手順

> 最終更新: 2026-01-28

## 前提条件

- Node.js 18以上
- Shopify Partner アカウント または ストア管理者権限
- GCP プロジェクト（BigQuery, GCS）

---

## 1. Shopify App 作成

### 1.1 Custom App の作成

1. Shopify Admin にログイン
2. **Settings** > **Apps and sales channels** > **Develop apps**
3. **Create an app** をクリック
4. App名を入力（例: `Data Pipeline`）

### 1.2 API スコープ設定

**Admin API access scopes** で以下を有効化：

| スコープ | 用途 |
|---------|------|
| `read_orders` | 注文・返金データ取得 |
| `read_products` | 商品・定期購入プラン取得 |
| `read_customers` | 顧客データ取得 |
| `read_own_subscription_contracts` | 定期購入契約取得 |

### 1.3 トークン取得

1. **Install app** をクリック
2. **Admin API access token** をコピー
3. **API secret key** をコピー

> **注意**: トークンは一度しか表示されません。安全に保管してください。

---

## 2. 環境変数設定

### 2.1 ローカル開発

```bash
cd src/shopify-client
cp .env.example .env
```

`.env` を編集：

```env
SHOPIFY_SHOP_DOMAIN=your-store.myshopify.com
SHOPIFY_ACCESS_TOKEN=shpat_xxxxxxxxxxxxx
SHOPIFY_API_SECRET_KEY=xxxxxxxxxxxxx
```

### 2.2 本番環境（GCP）

Secret Manager を使用：

```bash
# シークレット作成
gcloud secrets create shopify-access-token \
  --data-file=- <<< "shpat_xxxxxxxxxxxxx"

gcloud secrets create shopify-api-secret \
  --data-file=- <<< "xxxxxxxxxxxxx"

# Cloud Run / Cloud Functions に権限付与
gcloud secrets add-iam-policy-binding shopify-access-token \
  --member="serviceAccount:YOUR_SA@PROJECT.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

---

## 3. 接続テスト

### 3.1 認証確認

```bash
cd src/shopify-client
npm run build
npm run test:connection
```

期待される出力：
```
✅ Shop connection successful
   Shop: your-store.myshopify.com
   Plan: Shopify Plus
```

### 3.2 Bulk Operation テスト

```bash
npm run test:bulk-small
```

小規模データ（直近7日の注文）で動作確認。

---

## 4. BigQuery 設定

### 4.1 データセット作成

```bash
bq mk --location=asia-northeast1 \
  --dataset YOUR_PROJECT:shopify_raw
```

### 4.2 サービスアカウント権限

```bash
# BigQuery Data Editor
gcloud projects add-iam-policy-binding YOUR_PROJECT \
  --member="serviceAccount:YOUR_SA@PROJECT.iam.gserviceaccount.com" \
  --role="roles/bigquery.dataEditor"

# BigQuery Job User
gcloud projects add-iam-policy-binding YOUR_PROJECT \
  --member="serviceAccount:YOUR_SA@PROJECT.iam.gserviceaccount.com" \
  --role="roles/bigquery.jobUser"
```

---

## 5. dbt 設定

### 5.1 profiles.yml

`~/.dbt/profiles.yml`:

```yaml
shopify_analytics:
  target: prod
  outputs:
    prod:
      type: bigquery
      method: service-account
      project: YOUR_PROJECT
      dataset: shopify_analytics
      location: asia-northeast1
      keyfile: /path/to/service-account.json
      threads: 4
```

### 5.2 初回実行

```bash
cd dbt
dbt deps
dbt run --full-refresh
dbt test
```

---

## 6. 定期実行設定

### 6.1 Cloud Scheduler + Cloud Functions

推奨スケジュール：

| ジョブ | 頻度 | 説明 |
|-------|------|------|
| orders-sync | 毎時 | 注文データ増分取得 |
| full-refresh | 週1回 | 全データ再取得 |
| dbt-run | 毎時（orders-sync後） | dbt モデル更新 |

### 6.2 Cron 式

```
# orders-sync: 毎時0分
0 * * * *

# full-refresh: 日曜 3:00 AM JST
0 18 * * 0

# dbt-run: 毎時15分
15 * * * *
```

---

## 7. 監視設定

### 7.1 アラート条件

| 条件 | 閾値 | アクション |
|------|------|-----------|
| Bulk Operation 失敗 | 3回連続 | PagerDuty |
| データ遅延 | 2時間以上 | Slack通知 |
| dbt test 失敗 | 1回 | Slack通知 |

### 7.2 Cloud Monitoring

```bash
gcloud monitoring policies create \
  --policy-from-file=monitoring/alert-policy.yaml
```

---

## 8. トラブルシューティング

### 8.1 よくあるエラー

| エラー | 原因 | 対処 |
|--------|------|------|
| `401 Unauthorized` | トークン無効 | トークン再発行 |
| `429 Too Many Requests` | レート制限 | 待機時間を増やす |
| `BULK_OPERATION_RUNNING` | 既存ジョブ実行中 | 完了を待つ |

### 8.2 ログ確認

```bash
# Cloud Functions ログ
gcloud functions logs read shopify-sync --limit=50

# Bulk Operation ステータス
npm run bulk:status
```

---

## 9. セキュリティチェックリスト

- [ ] `.env` が `.gitignore` に含まれている
- [ ] 本番トークンは Secret Manager に保存
- [ ] サービスアカウントは最小権限
- [ ] VPC Service Controls 設定（オプション）
- [ ] 監査ログ有効化

---

## 問い合わせ先

| 担当 | 連絡先 |
|------|--------|
| インフラ | (担当部署へお問い合わせください) |
| Shopifyストア管理 | (担当部署へお問い合わせください) |
