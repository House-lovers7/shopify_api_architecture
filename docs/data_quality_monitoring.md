# データ品質監視ガイド

> 最終更新: 2026-01-28

---

## 1. 監視アーキテクチャ

```
┌─────────────────────────────────────────────────────────────┐
│                    Data Quality Monitoring                   │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐              │
│  │ dbt test │───▶│  BigQuery │───▶│  Alert   │              │
│  │ (定期)   │    │ (結果格納)│    │ (Slack等)│              │
│  └──────────┘    └──────────┘    └──────────┘              │
│        │                               │                     │
│        ▼                               ▼                     │
│  ┌──────────┐                   ┌──────────┐              │
│  │ 失敗時   │                   │ Dashboard │              │
│  │ store    │                   │ (Looker等)│              │
│  └──────────┘                   └──────────┘              │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. dbt テスト一覧

### 2.1 組み込みテスト（YAML定義）

| モデル | テスト | 重要度 | 説明 |
|--------|--------|--------|------|
| silver_fact_orders | not_null(order_key) | error | 主キー必須 |
| silver_fact_orders | unique(order_key) | error | 主キー一意性 |
| silver_fact_orders | accepted_values(order_subscription_type) | error | ENUM値検証 |
| silver_fact_line_items | relationships(order_key) | error | FK整合性 |
| silver_fact_line_items | accepted_range(quantity, min=1) | error | 数量正値 |
| silver_revenue_policies | accepted_values(policy_type) | error | Policy種別 |

### 2.2 カスタムテスト（SQLファイル）

| テストファイル | 重要度 | 説明 |
|---------------|--------|------|
| assert_no_orphan_line_items.sql | error | 孤立ラインアイテム検出 |
| assert_revenue_consistency.sql | warn | 売上整合性 |
| assert_subscription_logic_consistency.sql | error | 定期購入ロジック整合性 |

### 2.3 テスト実行

```bash
# 全テスト実行
dbt test --target prod

# 特定モデルのテストのみ
dbt test --select silver_fact_orders --target prod

# 失敗時にデータ保存
dbt test --store-failures --target prod

# 失敗データ確認
SELECT * FROM `PROJECT.dbt_test__audit.not_null_silver_fact_orders_order_key`
```

---

## 3. 監視メトリクス

### 3.1 データ鮮度（Freshness）

| メトリクス | 計算方法 | 閾値（warn） | 閾値（error） |
|-----------|---------|-------------|--------------|
| 注文データ鮮度 | NOW() - MAX(created_at_utc) | > 2時間 | > 6時間 |
| dbt最終実行 | NOW() - MAX(dw_updated_at) | > 3時間 | > 12時間 |

**監視クエリ**:

```sql
-- データ鮮度確認
SELECT
  'silver_fact_orders' AS model,
  MAX(created_at_utc) AS latest_record,
  TIMESTAMP_DIFF(CURRENT_TIMESTAMP(), MAX(created_at_utc), HOUR) AS hours_behind
FROM `PROJECT.shopify_analytics.silver_fact_orders`

UNION ALL

SELECT
  'silver_fact_line_items' AS model,
  MAX(dw_updated_at) AS latest_record,
  TIMESTAMP_DIFF(CURRENT_TIMESTAMP(), MAX(dw_updated_at), HOUR) AS hours_behind
FROM `PROJECT.shopify_analytics.silver_fact_line_items`
```

### 3.2 データ量（Volume）

| メトリクス | 計算方法 | 閾値（warn） | 閾値（error） |
|-----------|---------|-------------|--------------|
| 日次注文数 | COUNT(*) WHERE order_date = TODAY-1 | < 前週同曜日の50% | = 0 |
| 日次ラインアイテム数 | COUNT(*) | 前日比 > 200% | 前日比 > 500% |

**監視クエリ**:

```sql
-- 日次ボリューム推移
WITH daily_volume AS (
  SELECT
    order_date_jst,
    COUNT(*) AS order_count,
    SUM(net_product_sales) AS revenue
  FROM `PROJECT.shopify_analytics.silver_fact_orders`
  WHERE order_date_jst >= DATE_SUB(CURRENT_DATE(), INTERVAL 14 DAY)
  GROUP BY 1
)
SELECT
  order_date_jst,
  order_count,
  revenue,
  LAG(order_count) OVER (ORDER BY order_date_jst) AS prev_day_count,
  SAFE_DIVIDE(order_count, LAG(order_count) OVER (ORDER BY order_date_jst)) AS day_over_day
FROM daily_volume
ORDER BY order_date_jst DESC
```

### 3.3 データ整合性（Consistency）

| メトリクス | 計算方法 | 閾値 |
|-----------|---------|------|
| NULL率 | COUNTIF(col IS NULL) / COUNT(*) | カラム依存 |
| FK整合性 | 孤立レコード数 | = 0 |
| 売上差分 | ABS(line_items合計 - order合計) | < 1円/注文 |

**監視クエリ**:

```sql
-- NULL率監視
SELECT
  'net_product_sales' AS column_name,
  COUNTIF(net_product_sales IS NULL) AS null_count,
  COUNT(*) AS total_count,
  SAFE_DIVIDE(COUNTIF(net_product_sales IS NULL), COUNT(*)) * 100 AS null_pct
FROM `PROJECT.shopify_analytics.silver_fact_orders`
WHERE order_date_jst >= DATE_SUB(CURRENT_DATE(), INTERVAL 7 DAY)
```

---

## 4. アラート設定

### 4.1 Cloud Monitoring アラート

**アラートポリシー例**（YAML）:

```yaml
# monitoring/alert-policy-data-freshness.yaml
displayName: "Data Freshness Alert"
conditions:
  - displayName: "Orders data is stale"
    conditionThreshold:
      filter: 'metric.type="custom.googleapis.com/dbt/data_freshness_hours" resource.type="global"'
      comparison: COMPARISON_GT
      thresholdValue: 6
      duration: 300s
      aggregations:
        - alignmentPeriod: 300s
          perSeriesAligner: ALIGN_MAX
notificationChannels:
  - projects/PROJECT/notificationChannels/SLACK_CHANNEL_ID
alertStrategy:
  autoClose: 86400s
```

### 4.2 Slack通知設定

**Webhook URL設定**:

```bash
# Secret Manager に保存
gcloud secrets create slack-webhook-url \
  --data-file=- <<< "https://hooks.slack.com/services/xxx/yyy/zzz"
```

**通知フォーマット**:

```json
{
  "text": "🚨 Data Quality Alert",
  "blocks": [
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "*Alert*: Data freshness exceeded threshold\n*Model*: silver_fact_orders\n*Hours Behind*: 8\n*Threshold*: 6"
      }
    }
  ]
}
```

### 4.3 アラート重要度マトリクス

| 重要度 | 条件 | 通知先 | 対応時間 |
|--------|------|--------|---------|
| P1 (Critical) | データ同期停止 > 12時間 | PagerDuty + Slack | 即時 |
| P2 (High) | dbt test error | Slack #data-alerts | 4時間以内 |
| P3 (Medium) | dbt test warn | Slack #data-alerts | 翌営業日 |
| P4 (Low) | ボリューム異常 | 週次レポート | 週次確認 |

---

## 5. ダッシュボード

### 5.1 データ品質ダッシュボード（推奨項目）

**セクション1: データ鮮度**
- 各モデルの最終更新時刻
- 遅延時間（時間単位）
- ステータス（🟢正常 / 🟡警告 / 🔴異常）

**セクション2: テスト結果**
- 直近7日のテスト成功/失敗推移
- 失敗テスト一覧
- 失敗レコード数

**セクション3: ボリューム推移**
- 日次注文数グラフ
- 日次売上グラフ
- 前週比較

**セクション4: 異常検知**
- NULL率の推移
- 重複レコード検出
- 外れ値検出

### 5.2 Looker Studio クエリ例

```sql
-- ダッシュボード用: 日次サマリー
SELECT
  order_date_jst AS date,
  COUNT(*) AS orders,
  COUNTIF(is_cancelled) AS cancelled,
  COUNTIF(order_subscription_type != 'one_time_only') AS subscriptions,
  SUM(net_product_sales) AS revenue,
  AVG(net_product_sales) AS avg_order_value
FROM `PROJECT.shopify_analytics.silver_fact_orders`
WHERE order_date_jst >= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY)
GROUP BY 1
ORDER BY 1 DESC
```

---

## 6. 定期レポート

### 6.1 週次データ品質レポート

**送信日**: 毎週月曜 9:00 AM

**内容**:
1. 先週のデータ同期成功率
2. dbtテスト結果サマリー
3. データボリューム推移
4. 検出された異常一覧
5. 対応が必要な項目

### 6.2 月次データ品質レポート

**送信日**: 毎月第1営業日

**内容**:
1. 月間データ同期成功率
2. 月間dbtテスト結果
3. データ整合性スコア
4. パフォーマンス推移
5. 改善提案

---

## 7. トラブルシューティング

### 7.1 テスト失敗時の調査手順

```bash
# 1. 失敗テスト特定
dbt test --store-failures 2>&1 | grep "FAIL"

# 2. 失敗データ確認
bq query --use_legacy_sql=false '
SELECT * FROM `PROJECT.dbt_test__audit.FAILED_TEST_NAME`
LIMIT 100
'

# 3. 原因データのソース確認
bq query --use_legacy_sql=false '
SELECT * FROM `PROJECT.shopify_raw.orders`
WHERE id = "問題のID"
'
```

### 7.2 よくある品質問題と対処

| 問題 | 原因 | 対処 |
|------|------|------|
| NULL値急増 | API変更/欠損 | Shopify APIレスポンス確認 |
| 重複レコード | 再実行/Bulk Operation重複 | DISTINCT追加 or 重複排除 |
| FK不整合 | 参照先未ロード | 依存順序確認 |
| 型不一致 | スキーマ変更 | CAST追加 or スキーマ更新 |

---

## 8. 改善サイクル

```
┌─────────────────────────────────────────────────────────────┐
│                 Data Quality Improvement Cycle               │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│    ┌─────────┐                         ┌─────────┐         │
│    │ 監視    │ ───▶ 問題検知 ───────▶ │ 分析    │         │
│    │ Monitor │                         │ Analyze │         │
│    └─────────┘                         └─────────┘         │
│         ▲                                   │               │
│         │                                   ▼               │
│    ┌─────────┐                         ┌─────────┐         │
│    │ 検証    │ ◀─── テスト追加 ◀───── │ 改善    │         │
│    │ Verify  │                         │ Improve │         │
│    └─────────┘                         └─────────┘         │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

1. **監視**: メトリクス収集、アラート
2. **分析**: 根本原因特定
3. **改善**: コード修正、テスト追加
4. **検証**: 改善効果確認

---

## 更新履歴

| 日付 | 変更内容 | 担当者 |
|------|---------|--------|
| 2026-01-28 | 初版作成 | - |
