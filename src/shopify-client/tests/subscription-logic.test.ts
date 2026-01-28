/**
 * Subscription Logic Unit Tests
 *
 * モックデータを使用して定期購入の判定ロジックを検証
 * API接続不要でローカル実行可能
 */

import * as fs from "fs";
import * as path from "path";
import type { MoneyV2, LineItem } from "../src/types/order";

// ============================================
// Type Definitions
// ============================================

/** 購入タイプ */
type PurchaseType = "one_time" | "subscription_first" | "subscription_recurring";

/** 注文の定期購入タイプ */
type OrderSubscriptionType =
  | "one_time_only"
  | "subscription_first_only"
  | "subscription_recurring_only"
  | "mixed";

/** テスト用のLineItem（Shopify APIレスポンス形式） */
interface LineItemNode extends Omit<LineItem, "originalTotalSet" | "discountedTotalSet" | "discountAllocations"> {
  originalTotalSet: { shopMoney: MoneyV2 };
  discountedTotalSet: { shopMoney: MoneyV2 };
  discountAllocations: Array<{ allocatedAmountSet: { shopMoney: MoneyV2 } }>;
}

/** テスト用のOrder */
interface Order {
  id: string;
  name: string;
  lineItems: { edges: Array<{ node: LineItemNode }> };
}

interface ExpectedLineItem {
  line_item_gid: string;
  is_subscription: boolean;
  purchase_type: PurchaseType;
  selling_plan_id: string | null;
  selling_plan_name?: string;
  selling_plan_interval?: string;
  selling_plan_interval_count?: number;
  price_adjustment_position?: number | null;
}

interface ExpectedOrder {
  has_subscription_items: boolean;
  subscription_line_count: number;
  subscription_first_count?: number;
  subscription_recurring_count?: number;
  one_time_count: number;
  order_subscription_type: OrderSubscriptionType;
}

interface TestCase {
  id: string;
  description: string;
  order: Order;
  expected: {
    lineItems: ExpectedLineItem[];
    order: ExpectedOrder;
  };
}

// ============================================
// Logic Functions (matching dbt models)
// ============================================

/**
 * Extract line item data (matching stg_shopify_line_items.sql)
 */
function extractLineItem(lineItem: LineItemNode) {
  const allocation = lineItem.sellingPlanAllocation;
  const priceAdjustments = allocation?.priceAdjustments || [];

  // Get minimum position (matching SQL: MIN(position))
  const positions = priceAdjustments
    .map((adj) => adj.position)
    .filter((p) => p !== undefined && p !== null);
  const priceAdjustmentPosition =
    positions.length > 0 ? Math.min(...positions) : null;

  return {
    line_item_gid: lineItem.id,
    title: lineItem.title,
    sku: lineItem.sku,
    quantity: lineItem.quantity,
    original_total: parseFloat(lineItem.originalTotalSet.shopMoney.amount),
    discounted_total: parseFloat(lineItem.discountedTotalSet.shopMoney.amount),
    selling_plan_id: allocation?.sellingPlan?.id || null,
    selling_plan_name: allocation?.sellingPlan?.name || null,
    selling_plan_interval: allocation?.sellingPlan?.billingPolicy?.interval || null,
    selling_plan_interval_count:
      allocation?.sellingPlan?.billingPolicy?.intervalCount || null,
    selling_plan_min_cycles:
      allocation?.sellingPlan?.billingPolicy?.minCycles || null,
    selling_plan_max_cycles:
      allocation?.sellingPlan?.billingPolicy?.maxCycles || null,
    checkout_charge_amount: allocation?.checkoutChargeAmount
      ? parseFloat(allocation.checkoutChargeAmount.amount)
      : null,
    price_adjustment_position: priceAdjustmentPosition,
  };
}

/**
 * Enrich line item (matching int_line_items_enriched.sql)
 */
function enrichLineItem(extracted: ReturnType<typeof extractLineItem>) {
  const is_subscription = extracted.selling_plan_id !== null;

  // Purchase type determination (core logic)
  const purchase_type: PurchaseType =
    extracted.selling_plan_id === null
      ? "one_time"
      : extracted.price_adjustment_position === 1
        ? "subscription_first"
        : "subscription_recurring";

  const is_subscription_start =
    is_subscription && extracted.price_adjustment_position === 1;

  // Billing frequency
  const billing_frequency =
    extracted.selling_plan_interval !== null
      ? `${extracted.selling_plan_interval_count} ${extracted.selling_plan_interval}`
      : null;

  return {
    ...extracted,
    is_subscription,
    purchase_type,
    is_subscription_start,
    billing_frequency,
    net_line_sales: extracted.discounted_total,
  };
}

/**
 * Aggregate order subscription info (matching silver_fact_orders.sql CTE)
 * Optimized: Single loop for all aggregations
 */
function aggregateOrderSubscription(
  enrichedLineItems: ReturnType<typeof enrichLineItem>[]
) {
  // Single pass aggregation
  const agg = enrichedLineItems.reduce(
    (acc, li) => {
      if (li.is_subscription) acc.subscription_line_count++;

      switch (li.purchase_type) {
        case "subscription_first":
          acc.subscription_first_count++;
          acc.subscription_first_sales += li.net_line_sales;
          break;
        case "subscription_recurring":
          acc.subscription_recurring_count++;
          acc.subscription_recurring_sales += li.net_line_sales;
          break;
        case "one_time":
          acc.one_time_count++;
          acc.one_time_sales += li.net_line_sales;
          break;
      }
      return acc;
    },
    {
      subscription_line_count: 0,
      subscription_first_count: 0,
      subscription_recurring_count: 0,
      one_time_count: 0,
      subscription_first_sales: 0,
      subscription_recurring_sales: 0,
      one_time_sales: 0,
    }
  );

  const total_line_count = enrichedLineItems.length;
  const has_subscription_items = agg.subscription_line_count > 0;

  // Order type classification (matching CASE in silver_fact_orders.sql)
  const order_subscription_type: OrderSubscriptionType =
    agg.subscription_first_count > 0 &&
    agg.subscription_recurring_count === 0 &&
    agg.one_time_count === 0
      ? "subscription_first_only"
      : agg.subscription_recurring_count > 0 &&
          agg.subscription_first_count === 0 &&
          agg.one_time_count === 0
        ? "subscription_recurring_only"
        : agg.one_time_count > 0 && agg.subscription_line_count === 0
          ? "one_time_only"
          : (agg.subscription_line_count > 0 && agg.one_time_count > 0) ||
              (agg.subscription_first_count > 0 && agg.subscription_recurring_count > 0)
            ? "mixed"
            : "one_time_only";

  return {
    ...agg,
    total_line_count,
    has_subscription_items,
    order_subscription_type,
  };
}

// ============================================
// Test Runner
// ============================================

interface TestResult {
  testId: string;
  description: string;
  passed: boolean;
  errors: string[];
}

function runTest(testCase: TestCase): TestResult {
  const errors: string[] = [];

  // Extract and enrich line items
  const extractedLineItems = testCase.order.lineItems.edges.map((edge) =>
    extractLineItem(edge.node)
  );
  const enrichedLineItems = extractedLineItems.map(enrichLineItem);

  // Verify line item expectations
  testCase.expected.lineItems.forEach((expected) => {
    const actual = enrichedLineItems.find(
      (li) => li.line_item_gid === expected.line_item_gid
    );

    if (!actual) {
      errors.push(`LineItem ${expected.line_item_gid} not found`);
      return;
    }

    if (actual.is_subscription !== expected.is_subscription) {
      errors.push(
        `[${expected.line_item_gid}] is_subscription: expected ${expected.is_subscription}, got ${actual.is_subscription}`
      );
    }

    if (actual.purchase_type !== expected.purchase_type) {
      errors.push(
        `[${expected.line_item_gid}] purchase_type: expected "${expected.purchase_type}", got "${actual.purchase_type}"`
      );
    }

    if (actual.selling_plan_id !== expected.selling_plan_id) {
      errors.push(
        `[${expected.line_item_gid}] selling_plan_id: expected ${expected.selling_plan_id}, got ${actual.selling_plan_id}`
      );
    }

    if (
      expected.price_adjustment_position !== undefined &&
      actual.price_adjustment_position !== expected.price_adjustment_position
    ) {
      errors.push(
        `[${expected.line_item_gid}] price_adjustment_position: expected ${expected.price_adjustment_position}, got ${actual.price_adjustment_position}`
      );
    }

    if (
      expected.selling_plan_interval !== undefined &&
      actual.selling_plan_interval !== expected.selling_plan_interval
    ) {
      errors.push(
        `[${expected.line_item_gid}] selling_plan_interval: expected ${expected.selling_plan_interval}, got ${actual.selling_plan_interval}`
      );
    }

    if (
      expected.selling_plan_interval_count !== undefined &&
      actual.selling_plan_interval_count !== expected.selling_plan_interval_count
    ) {
      errors.push(
        `[${expected.line_item_gid}] selling_plan_interval_count: expected ${expected.selling_plan_interval_count}, got ${actual.selling_plan_interval_count}`
      );
    }
  });

  // Verify order-level aggregation
  const orderAgg = aggregateOrderSubscription(enrichedLineItems);
  const expectedOrder = testCase.expected.order;

  if (orderAgg.has_subscription_items !== expectedOrder.has_subscription_items) {
    errors.push(
      `[Order] has_subscription_items: expected ${expectedOrder.has_subscription_items}, got ${orderAgg.has_subscription_items}`
    );
  }

  if (orderAgg.subscription_line_count !== expectedOrder.subscription_line_count) {
    errors.push(
      `[Order] subscription_line_count: expected ${expectedOrder.subscription_line_count}, got ${orderAgg.subscription_line_count}`
    );
  }

  if (orderAgg.one_time_count !== expectedOrder.one_time_count) {
    errors.push(
      `[Order] one_time_count: expected ${expectedOrder.one_time_count}, got ${orderAgg.one_time_count}`
    );
  }

  if (
    expectedOrder.subscription_first_count !== undefined &&
    orderAgg.subscription_first_count !== expectedOrder.subscription_first_count
  ) {
    errors.push(
      `[Order] subscription_first_count: expected ${expectedOrder.subscription_first_count}, got ${orderAgg.subscription_first_count}`
    );
  }

  if (
    expectedOrder.subscription_recurring_count !== undefined &&
    orderAgg.subscription_recurring_count !== expectedOrder.subscription_recurring_count
  ) {
    errors.push(
      `[Order] subscription_recurring_count: expected ${expectedOrder.subscription_recurring_count}, got ${orderAgg.subscription_recurring_count}`
    );
  }

  if (orderAgg.order_subscription_type !== expectedOrder.order_subscription_type) {
    errors.push(
      `[Order] order_subscription_type: expected "${expectedOrder.order_subscription_type}", got "${orderAgg.order_subscription_type}"`
    );
  }

  return {
    testId: testCase.id,
    description: testCase.description,
    passed: errors.length === 0,
    errors,
  };
}

// ============================================
// Main
// ============================================

async function main() {
  console.log("=".repeat(60));
  console.log("Subscription Logic Unit Tests");
  console.log("=".repeat(60));
  console.log();

  // Load mock data
  const fixturesPath = path.join(__dirname, "fixtures", "mock-orders.json");
  const mockData = JSON.parse(fs.readFileSync(fixturesPath, "utf-8"));
  const testCases: TestCase[] = mockData.testCases;

  console.log(`Loaded ${testCases.length} test cases\n`);

  // Run tests
  const results: TestResult[] = [];
  for (const testCase of testCases) {
    const result = runTest(testCase);
    results.push(result);

    const status = result.passed ? "✅ PASS" : "❌ FAIL";
    console.log(`${status} | ${result.testId}: ${result.description}`);

    if (!result.passed) {
      result.errors.forEach((err) => console.log(`       └─ ${err}`));
    }
  }

  // Summary
  console.log();
  console.log("=".repeat(60));
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log("=".repeat(60));

  // Exit with error code if any test failed
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
