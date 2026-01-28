# トラブルシューティングガイド

> 最終更新: 2026-01-28

---

## 1. Shopify API エラー

### 1.1 認証エラー（401 Unauthorized）

**症状**:
```
Error: Request failed with status code 401
GraphQL Error: Unauthorized
```

**原因**:
- アクセストークンが無効または失効
- APIスコープ不足

**対処**:

```bash
# 1. トークン確認
echo $SHOPIFY_ACCESS_TOKEN | head -c 20

# 2. トークンが shpat_ で始まることを確認
# 3. Shopify Admin で新しいトークンを発行

# Shopify Admin → Settings → Apps → Develop apps → [App名] → API credentials
# → "Reveal token once" をクリック（初回のみ）
# または新しいトークンを再発行
```

**予防策**:
- トークンは Secret Manager で管理
- トークンローテーションを定期的に実施

---

### 1.2 レート制限（429 Too Many Requests）

**症状**:
```
Error: Throttled
Extensions: { code: "THROTTLED", ... }
```

**原因**:
- API呼び出し頻度が制限超過
- Bulk Operation の同時実行

**対処**:

```bash
# 1. 現在のレート状況確認
npm run bulk:status

# 2. 待機後にリトライ（自動リトライ機能あり）
# デフォルト: 1秒待機 → リトライ（最大3回）

# 3. 手動で待機が必要な場合
sleep 60 && npm run bulk:retry
```

**レート制限の閾値**（Standard Plan）:

| リソース | 制限 |
|---------|------|
| GraphQL コスト | 50 points/sec |
| バケットサイズ | 2,000 points |
| Bulk Operation | 1つのみ同時実行 |

---

### 1.3 Bulk Operation エラー

#### BULK_OPERATION_RUNNING

**症状**:
```
Error: A bulk operation is already running
```

**対処**:

```bash
# 1. 実行中のジョブ確認
npm run bulk:status

# 2. 完了を待つか、キャンセル
npm run bulk:cancel

# 3. 再実行
npm run bulk:start
```

#### BULK_OPERATION_FAILED

**症状**:
```
Status: FAILED
ErrorCode: ACCESS_DENIED / INTERNAL_SERVER_ERROR / TIMEOUT
```

**対処**:

| エラーコード | 原因 | 対処 |
|-------------|------|------|
| ACCESS_DENIED | 権限不足 | APIスコープ確認 |
| INTERNAL_SERVER_ERROR | Shopify側エラー | 時間を置いてリトライ |
| TIMEOUT | タイムアウト | クエリ分割（期間短縮） |

```bash
# タイムアウト対策: 期間を分割して取得
npm run bulk:start -- --from 2026-01-01 --to 2026-01-15
npm run bulk:start -- --from 2026-01-16 --to 2026-01-31
```

---

## 2. BigQuery エラー

### 2.1 クォータ超過

**症状**:
```
Quota exceeded: Your project exceeded quota for free query bytes scanned.
```

**対処**:

```bash
# 1. クォータ使用量確認
bq show --project_id=PROJECT --format=prettyjson

# 2. 一時的な対策: クエリ最適化
# - SELECT * を避ける
# - パーティションフィルタを使用
# - LIMIT を追加

# 3. 恒久対策: クォータ引き上げ申請
# GCP Console → IAM & Admin → Quotas
```

### 2.2 テーブル権限エラー

**症状**:
```
Access Denied: Table PROJECT:dataset.table: User does not have permission
```

**対処**:

```bash
# 1. 現在の権限確認
bq show --format=prettyjson PROJECT:dataset.table | jq '.access'

# 2. 権限付与
bq update --source /dev/stdin PROJECT:dataset.table << EOF
{
  "access": [
    {"role": "WRITER", "userByEmail": "sa@project.iam.gserviceaccount.com"}
  ]
}
EOF
```

---

## 3. dbt エラー

### 3.1 コンパイルエラー

**症状**:
```
Compilation Error in model xxx
  'yyy' is undefined
```

**対処**:

```bash
# 1. 構文チェック
dbt compile --select model_name

# 2. よくある原因
# - ref() の参照先モデルが存在しない
# - マクロの引数不足
# - Jinja構文エラー（{% %} の閉じ忘れ）

# 3. 依存関係確認
dbt ls --select +model_name
```

### 3.2 テスト失敗

**症状**:
```
Failure in test xxx
Got 42 results, configured to fail if != 0
```

**対処**:

```bash
# 1. 失敗データ確認
dbt test --select model_name --store-failures

# 2. 失敗レコード確認（BigQuery）
SELECT * FROM `PROJECT.dbt_test__audit.xxx`

# 3. 原因別対処
```

| テスト種類 | 失敗原因 | 対処 |
|-----------|---------|------|
| not_null | NULLデータ混入 | ソースデータ確認 |
| unique | 重複データ | 重複排除ロジック確認 |
| relationships | 孤立レコード | FK制約確認 |
| accepted_values | 想定外の値 | ENUMマスタ更新 |

### 3.3 実行時エラー

**症状**:
```
Runtime Error in model xxx
  Resources exceeded during query execution
```

**対処**:

```bash
# 1. クエリコスト確認
# BigQuery Console で Dry Run

# 2. 最適化オプション
# - パーティションプルーニング追加
# - クラスタリング活用
# - 中間テーブル分割

# 3. incremental モデルに変更
# {{ config(materialized='incremental') }}
```

---

## 4. データ品質問題

### 4.1 売上金額の不整合

**症状**:
- Gold層の売上とShopify Adminの数値が一致しない

**調査手順**:

```sql
-- 1. 特定日のデータ確認
SELECT
  order_name,
  net_product_sales,
  is_cancelled,
  order_subscription_type
FROM `PROJECT.shopify_analytics.silver_fact_orders`
WHERE order_date_jst = '2026-01-27'
ORDER BY net_product_sales DESC
LIMIT 20;

-- 2. キャンセル注文の確認
SELECT
  COUNT(*) AS cancelled_count,
  SUM(net_product_sales) AS cancelled_amount
FROM `PROJECT.shopify_analytics.silver_fact_orders`
WHERE order_date_jst = '2026-01-27'
  AND is_cancelled = TRUE;

-- 3. Policy別の売上確認
SELECT
  policy_version_label,
  SUM(calculated_revenue) AS revenue
FROM `PROJECT.shopify_analytics.silver_order_revenue_calc`
WHERE revenue_date = '2026-01-27'
GROUP BY 1;
```

**よくある差異原因**:

| 差異原因 | 確認方法 | 対処 |
|---------|---------|------|
| キャンセル除外 | is_cancelled フラグ | Policy設定確認 |
| 返品控除 | refund_amount | 返品処理タイミング確認 |
| 税込/税抜 | tax_handling | Policy設定確認 |
| 送料含む/除く | shipping_handling | Policy設定確認 |

### 4.2 定期購入の分類ミス

**症状**:
- subscription_first と subscription_recurring の分類が不正確

**調査手順**:

```sql
-- 1. 定期購入ラインアイテムの詳細確認
SELECT
  order_name,
  product_title,
  purchase_type,
  selling_plan_name,
  price_adjustment_position
FROM `PROJECT.shopify_analytics.silver_fact_line_items`
WHERE is_subscription = TRUE
  AND order_date_jst = '2026-01-27'
ORDER BY order_name;

-- 2. position値の分布確認
SELECT
  price_adjustment_position,
  COUNT(*) AS count
FROM `PROJECT.shopify_analytics.silver_fact_line_items`
WHERE is_subscription = TRUE
GROUP BY 1
ORDER BY 1;
```

**対処**:
- position = 1 → subscription_first（正常）
- position > 1 → subscription_recurring（正常）
- position = NULL → subscription_recurring（仕様通り）

---

## 5. パフォーマンス問題

### 5.1 Bulk Operation が遅い

**症状**:
- データ取得に数時間かかる

**対処**:

```bash
# 1. 取得期間を分割
# 1年分 → 四半期ごと

# 2. 不要なフィールドを削減
# queries.ts で取得フィールドを見直し

# 3. Shopifyプランのアップグレード検討
# Plus プラン: バケットサイズ 20,000 points
```

### 5.2 dbt実行が遅い

**症状**:
- dbt run に1時間以上かかる

**対処**:

```bash
# 1. 並列度を上げる
dbt run --threads 8

# 2. incremental モデルに変更
# full-refresh は週1回のみ

# 3. 特定モデルのみ実行
dbt run --select model_name+  # 下流も含む
dbt run --select +model_name  # 上流も含む
```

---

## 6. ログ確認コマンド集

```bash
# Shopify API クライアントログ
gcloud functions logs read shopify-sync --limit=50

# dbt ログ
cat dbt/logs/dbt.log | tail -100

# BigQuery ジョブ履歴
bq ls -j --max_results=20

# Cloud Scheduler 実行履歴
gcloud scheduler jobs list
gcloud scheduler jobs describe JOB_NAME
```

---

## 7. 緊急連絡先

| 状況 | 連絡先 |
|------|--------|
| Shopify API 障害 | https://status.shopify.com |
| GCP 障害 | https://status.cloud.google.com |
| 社内エスカレーション | [PagerDuty/Slack] |

---

## 更新履歴

| 日付 | 変更内容 | 担当者 |
|------|---------|--------|
| 2026-01-28 | 初版作成 | - |
