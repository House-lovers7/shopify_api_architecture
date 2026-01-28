# Shopify Client

Shopify GraphQL Admin APIクライアント - 定期購入対応データパイプライン

---

## 概要

ShopifyストアからBulk Operations APIを使用して注文データを取得し、定期購入（サブスクリプション）の初回/継続を判定するクライアントライブラリ。

### 主な機能

- **Bulk Operations**: 大量注文データの効率的な取得
- **定期購入判定**: `priceAdjustments.position` による初回/継続の自動判定
- **型安全**: TypeScript完全対応
- **テスト済み**: 7つのテストケースでロジック検証済み

---

## クイックスタート

### 1. インストール

```bash
cd src/shopify-client
npm install
```

### 2. 環境設定

`.env` ファイルを作成:

```bash
cp env-template.txt .env
```

```env
SHOPIFY_SHOP_DOMAIN=your-store.myshopify.com
SHOPIFY_ACCESS_TOKEN=shpat_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
SHOPIFY_API_VERSION=2025-07
```

### 3. テスト実行

```bash
# 定期購入ロジックテスト
npm run test:subscription

# 型検証テスト
npm run test:types

# 全テスト
npm run test:all
```

### 4. ビルド

```bash
npm run build
```

---

## ディレクトリ構造

```
src/shopify-client/
├── src/
│   ├── bulk-operations/
│   │   └── queries.ts       # GraphQLクエリ定義
│   ├── types/
│   │   └── order.ts         # TypeScript型定義
│   └── index.ts
├── tests/
│   ├── subscription-logic.test.ts  # 定期購入判定テスト
│   ├── type-validation.test.ts     # 型検証テスト
│   └── fixtures/
│       └── mock-orders.json        # テスト用モックデータ
├── scripts/
│   ├── test-subscription-api.ts    # API接続テスト
│   └── create-test-order.ts        # テスト注文作成
└── package.json
```

---

## 定期購入判定ロジック

### 判定フロー

```
LineItem
    │
    └─ sellingPlanAllocation が存在する？
           │
           ├─ NO ──→ one_time（通常購入）
           │
           └─ YES ─→ priceAdjustments.position を確認
                         │
                         ├─ position = 1 ──→ subscription_first（定期初回）
                         │
                         └─ position > 1 or NULL ──→ subscription_recurring（定期継続）
```

### 購入タイプ

| 値 | 説明 | 条件 |
|----|------|------|
| `one_time` | 通常購入 | `sellingPlanAllocation = null` |
| `subscription_first` | 定期初回 | `position = 1` |
| `subscription_recurring` | 定期継続 | `position > 1 or null` |

---

## 使用可能なスクリプト

| コマンド | 説明 |
|---------|------|
| `npm run build` | TypeScriptビルド |
| `npm run test:subscription` | 定期購入ロジックテスト |
| `npm run test:types` | 型検証テスト |
| `npm run test:all` | 全テスト実行 |
| `npm run test:api` | Shopify API接続テスト |
| `npm run bulk:orders` | 注文データBulk取得 |
| `npm run lint` | ESLintチェック |

---

## API リファレンス

### GraphQL クエリ

```typescript
import { ORDERS_BULK_QUERY, buildOrdersQuery } from './bulk-operations/queries';

// 日付指定でクエリ生成
const query = buildOrdersQuery('2026-01-01');
```

### Bulk Operations 実行

```typescript
import { BulkOperationExecutor, parseJsonlFromUrl } from "./index.js";

const executor = new BulkOperationExecutor();

// 注文データを取得
const query = buildOrdersQuery("2024-01-01");
const url = await executor.execute(query);

// JSONLをパース
const records = await parseJsonlFromUrl(url);
console.log(`取得件数: ${records.length}`);
```

### 型定義

```typescript
import type {
  ShopifyOrder,
  LineItem,
  SellingPlanAllocation,
  MoneyV2,
} from './types/order';
```

---

## テストケース

| ID | 説明 | 期待結果 |
|----|------|---------|
| TC001 | 通常購入のみ | `one_time` |
| TC002 | 定期初回（position=1） | `subscription_first` |
| TC003 | 定期継続（position=2） | `subscription_recurring` |
| TC004 | 定期継続（position空） | `subscription_recurring` |
| TC005 | 通常 + 定期初回 | `mixed` |
| TC006 | 定期初回 + 定期継続 | `mixed` |
| TC007 | 複数priceAdjustments | MIN(position)で判定 |

---

## 環境変数

| 変数名 | 説明 | 例 |
|:-------|:-----|:---|
| `SHOPIFY_SHOP_DOMAIN` | ストアドメイン | `your-store.myshopify.com` |
| `SHOPIFY_ACCESS_TOKEN` | Admin API アクセストークン | `shpat_xxx...` |
| `SHOPIFY_API_SECRET_KEY` | API シークレットキー | `xxx...` |
| `SHOPIFY_API_VERSION` | API バージョン | `2025-07` |
| `LOG_LEVEL` | ログレベル | `info` |

---

## 必要な権限

| スコープ | 用途 |
|---------|------|
| `read_orders` | 注文データ取得 |
| `read_products` | 商品データ取得 |
| `read_customers` | 顧客データ取得（オプション） |

---

## レートリミット

- GraphQL: 50ポイント/秒、バケット2,000〜20,000ポイント
- クライアントが自動的にレートリミットを管理
- Bulk Operationsはレートリミットなし（同時実行1件のみ）

---

## 関連ドキュメント

| ドキュメント | 場所 |
|-------------|------|
| エンジニア引継ぎ | `docs/engineer_handover.md` |
| APIリファレンス | `docs/api_reference.md` |
| データ辞書 | `docs/data_dictionary.md` |
| 定期購入ロジック仕様 | `docs/subscription_logic.md` |
| テスト仕様書 | `docs/test_specifications.md` |

---

## トラブルシューティング

### `sellingPlanAllocation` が常にnull

- 開発ストアの場合、Shopify Subscriptionsアプリのインストールが必要
- mikawayaなど外部サブスクアプリは公式APIでデータ取得可能か確認

### `ACCESS_DENIED` エラー

- アプリのアクセススコープを確認
- `read_orders` スコープが付与されているか確認

### テストが失敗する

```bash
# TypeScriptコンパイルエラーの確認
npx tsc --noEmit

# 依存関係の再インストール
rm -rf node_modules package-lock.json
npm install
```

---

## 技術スタック

| 技術 | バージョン |
|------|-----------|
| Node.js | 20+ |
| TypeScript | 5.3+ |
| Shopify API | 2025-07 |

---

## 変更履歴

| バージョン | 日付 | 変更内容 |
|-----------|------|---------|
| 1.0.0 | 2026-01-28 | 初回リリース - 定期購入判定機能 |
