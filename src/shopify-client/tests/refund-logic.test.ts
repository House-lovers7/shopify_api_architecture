/**
 * Refund Logic Unit Tests (SR05)
 *
 * モックデータを使用して返金の判定ロジックを検証
 * API接続不要でローカル実行可能
 */

import type { MoneyV2 } from "../src/types/order";

// ============================================
// Type Definitions
// ============================================

/** RestockType from Shopify API */
type RestockType = "CANCEL" | "RETURN" | "NO_RESTOCK" | "LEGACY_RESTOCK";

/** RefundLineItem from API response */
interface RefundLineItemNode {
  lineItem: { id: string };
  quantity: number;
  subtotalSet: { shopMoney: MoneyV2 };
  restockType: RestockType;
}

/** RefundShippingLine from API response */
interface RefundShippingLineNode {
  subtotalAmountSet: { shopMoney: MoneyV2 };
}

/** Refund from API response */
interface RefundNode {
  id: string;
  createdAt: string;
  note: string | null;
  totalRefundedSet: { shopMoney: MoneyV2 };
  refundLineItems: { edges: Array<{ node: RefundLineItemNode }> };
  refundShippingLines: { edges: Array<{ node: RefundShippingLineNode }> };
}

/** Processed refund data (matching dbt model) */
interface ProcessedRefund {
  refund_id: string;
  refund_gid: string;
  total_refunded_amount: number;
  refund_product_amount: number;
  refund_shipping_amount: number;
  amount_discrepancy: number;
  is_amount_valid: boolean;
  refund_type: "product_only" | "shipping_only" | "product_and_shipping" | "adjustment";
  return_amount: number;
  cancellation_amount: number;
  has_returns: boolean;
  has_cancellations: boolean;
}

interface TestCase {
  id: string;
  description: string;
  refund: RefundNode;
  expected: ProcessedRefund;
}

// ============================================
// Logic Functions (matching dbt models)
// ============================================

/**
 * Process refund line items (matching int_refund_line_items.sql)
 */
function processRefundLineItems(refund: RefundNode) {
  return refund.refundLineItems.edges.map((edge) => {
    const node = edge.node;
    return {
      original_line_item_gid: node.lineItem.id,
      refund_quantity: node.quantity,
      refund_subtotal: parseFloat(node.subtotalSet.shopMoney.amount),
      restock_type: node.restockType,
      is_return: node.restockType === "RETURN",
      is_cancellation: node.restockType === "CANCEL",
      is_no_restock: node.restockType === "NO_RESTOCK",
    };
  });
}

/**
 * Process refund (matching int_refunds_enriched.sql and silver_fact_refunds.sql)
 */
function processRefund(refund: RefundNode): ProcessedRefund {
  const refundLineItems = processRefundLineItems(refund);

  // Calculate product refund from line items
  const refund_product_amount = refundLineItems.reduce(
    (sum, li) => sum + li.refund_subtotal,
    0
  );

  // Calculate shipping refund
  const refund_shipping_amount = refund.refundShippingLines.edges.reduce(
    (sum, edge) => sum + parseFloat(edge.node.subtotalAmountSet.shopMoney.amount),
    0
  );

  const total_refunded_amount = parseFloat(
    refund.totalRefundedSet.shopMoney.amount
  );

  // Amount validation
  const amount_discrepancy =
    total_refunded_amount - (refund_product_amount + refund_shipping_amount);
  const is_amount_valid = Math.abs(amount_discrepancy) < 0.01;

  // Restock type breakdown
  const return_amount = refundLineItems
    .filter((li) => li.is_return)
    .reduce((sum, li) => sum + li.refund_subtotal, 0);

  const cancellation_amount = refundLineItems
    .filter((li) => li.is_cancellation)
    .reduce((sum, li) => sum + li.refund_subtotal, 0);

  const has_returns = refundLineItems.some((li) => li.is_return);
  const has_cancellations = refundLineItems.some((li) => li.is_cancellation);

  // Refund type classification
  const refund_type: ProcessedRefund["refund_type"] =
    refund_shipping_amount > 0 && refund_product_amount > 0
      ? "product_and_shipping"
      : refund_shipping_amount > 0
        ? "shipping_only"
        : refund_product_amount > 0
          ? "product_only"
          : "adjustment";

  // Extract ID from GID
  const refund_id = refund.id.replace(/^gid:\/\/shopify\/Refund\//, "");

  return {
    refund_id,
    refund_gid: refund.id,
    total_refunded_amount,
    refund_product_amount,
    refund_shipping_amount,
    amount_discrepancy,
    is_amount_valid,
    refund_type,
    return_amount,
    cancellation_amount,
    has_returns,
    has_cancellations,
  };
}

// ============================================
// Test Cases
// ============================================

const testCases: TestCase[] = [
  {
    id: "refund-001",
    description: "Product-only refund with RETURN restock",
    refund: {
      id: "gid://shopify/Refund/123456789",
      createdAt: "2026-01-15T10:30:00Z",
      note: "Customer requested return",
      totalRefundedSet: { shopMoney: { amount: "5000.00", currencyCode: "JPY" } },
      refundLineItems: {
        edges: [
          {
            node: {
              lineItem: { id: "gid://shopify/LineItem/111" },
              quantity: 1,
              subtotalSet: { shopMoney: { amount: "5000.00", currencyCode: "JPY" } },
              restockType: "RETURN",
            },
          },
        ],
      },
      refundShippingLines: { edges: [] },
    },
    expected: {
      refund_id: "123456789",
      refund_gid: "gid://shopify/Refund/123456789",
      total_refunded_amount: 5000.0,
      refund_product_amount: 5000.0,
      refund_shipping_amount: 0,
      amount_discrepancy: 0,
      is_amount_valid: true,
      refund_type: "product_only",
      return_amount: 5000.0,
      cancellation_amount: 0,
      has_returns: true,
      has_cancellations: false,
    },
  },
  {
    id: "refund-002",
    description: "Product-only refund with CANCEL restock",
    refund: {
      id: "gid://shopify/Refund/234567890",
      createdAt: "2026-01-16T14:00:00Z",
      note: "Order cancelled before shipping",
      totalRefundedSet: { shopMoney: { amount: "3000.00", currencyCode: "JPY" } },
      refundLineItems: {
        edges: [
          {
            node: {
              lineItem: { id: "gid://shopify/LineItem/222" },
              quantity: 2,
              subtotalSet: { shopMoney: { amount: "3000.00", currencyCode: "JPY" } },
              restockType: "CANCEL",
            },
          },
        ],
      },
      refundShippingLines: { edges: [] },
    },
    expected: {
      refund_id: "234567890",
      refund_gid: "gid://shopify/Refund/234567890",
      total_refunded_amount: 3000.0,
      refund_product_amount: 3000.0,
      refund_shipping_amount: 0,
      amount_discrepancy: 0,
      is_amount_valid: true,
      refund_type: "product_only",
      return_amount: 0,
      cancellation_amount: 3000.0,
      has_returns: false,
      has_cancellations: true,
    },
  },
  {
    id: "refund-003",
    description: "Shipping-only refund",
    refund: {
      id: "gid://shopify/Refund/345678901",
      createdAt: "2026-01-17T09:15:00Z",
      note: "Shipping fee refunded due to delay",
      totalRefundedSet: { shopMoney: { amount: "500.00", currencyCode: "JPY" } },
      refundLineItems: { edges: [] },
      refundShippingLines: {
        edges: [
          {
            node: {
              subtotalAmountSet: { shopMoney: { amount: "500.00", currencyCode: "JPY" } },
            },
          },
        ],
      },
    },
    expected: {
      refund_id: "345678901",
      refund_gid: "gid://shopify/Refund/345678901",
      total_refunded_amount: 500.0,
      refund_product_amount: 0,
      refund_shipping_amount: 500.0,
      amount_discrepancy: 0,
      is_amount_valid: true,
      refund_type: "shipping_only",
      return_amount: 0,
      cancellation_amount: 0,
      has_returns: false,
      has_cancellations: false,
    },
  },
  {
    id: "refund-004",
    description: "Product and shipping refund combined",
    refund: {
      id: "gid://shopify/Refund/456789012",
      createdAt: "2026-01-18T16:45:00Z",
      note: "Full refund including shipping",
      totalRefundedSet: { shopMoney: { amount: "8500.00", currencyCode: "JPY" } },
      refundLineItems: {
        edges: [
          {
            node: {
              lineItem: { id: "gid://shopify/LineItem/333" },
              quantity: 1,
              subtotalSet: { shopMoney: { amount: "5000.00", currencyCode: "JPY" } },
              restockType: "RETURN",
            },
          },
          {
            node: {
              lineItem: { id: "gid://shopify/LineItem/444" },
              quantity: 1,
              subtotalSet: { shopMoney: { amount: "2500.00", currencyCode: "JPY" } },
              restockType: "RETURN",
            },
          },
        ],
      },
      refundShippingLines: {
        edges: [
          {
            node: {
              subtotalAmountSet: { shopMoney: { amount: "1000.00", currencyCode: "JPY" } },
            },
          },
        ],
      },
    },
    expected: {
      refund_id: "456789012",
      refund_gid: "gid://shopify/Refund/456789012",
      total_refunded_amount: 8500.0,
      refund_product_amount: 7500.0,
      refund_shipping_amount: 1000.0,
      amount_discrepancy: 0,
      is_amount_valid: true,
      refund_type: "product_and_shipping",
      return_amount: 7500.0,
      cancellation_amount: 0,
      has_returns: true,
      has_cancellations: false,
    },
  },
  {
    id: "refund-005",
    description: "Mixed restock types (RETURN and CANCEL)",
    refund: {
      id: "gid://shopify/Refund/567890123",
      createdAt: "2026-01-19T11:30:00Z",
      note: "Partial return, partial cancel",
      totalRefundedSet: { shopMoney: { amount: "4000.00", currencyCode: "JPY" } },
      refundLineItems: {
        edges: [
          {
            node: {
              lineItem: { id: "gid://shopify/LineItem/555" },
              quantity: 1,
              subtotalSet: { shopMoney: { amount: "2500.00", currencyCode: "JPY" } },
              restockType: "RETURN",
            },
          },
          {
            node: {
              lineItem: { id: "gid://shopify/LineItem/666" },
              quantity: 1,
              subtotalSet: { shopMoney: { amount: "1500.00", currencyCode: "JPY" } },
              restockType: "CANCEL",
            },
          },
        ],
      },
      refundShippingLines: { edges: [] },
    },
    expected: {
      refund_id: "567890123",
      refund_gid: "gid://shopify/Refund/567890123",
      total_refunded_amount: 4000.0,
      refund_product_amount: 4000.0,
      refund_shipping_amount: 0,
      amount_discrepancy: 0,
      is_amount_valid: true,
      refund_type: "product_only",
      return_amount: 2500.0,
      cancellation_amount: 1500.0,
      has_returns: true,
      has_cancellations: true,
    },
  },
  {
    id: "refund-006",
    description: "NO_RESTOCK refund (damaged goods)",
    refund: {
      id: "gid://shopify/Refund/678901234",
      createdAt: "2026-01-20T08:00:00Z",
      note: "Damaged on arrival - no restock",
      totalRefundedSet: { shopMoney: { amount: "1200.00", currencyCode: "JPY" } },
      refundLineItems: {
        edges: [
          {
            node: {
              lineItem: { id: "gid://shopify/LineItem/777" },
              quantity: 1,
              subtotalSet: { shopMoney: { amount: "1200.00", currencyCode: "JPY" } },
              restockType: "NO_RESTOCK",
            },
          },
        ],
      },
      refundShippingLines: { edges: [] },
    },
    expected: {
      refund_id: "678901234",
      refund_gid: "gid://shopify/Refund/678901234",
      total_refunded_amount: 1200.0,
      refund_product_amount: 1200.0,
      refund_shipping_amount: 0,
      amount_discrepancy: 0,
      is_amount_valid: true,
      refund_type: "product_only",
      return_amount: 0,
      cancellation_amount: 0,
      has_returns: false,
      has_cancellations: false,
    },
  },
];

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
  const actual = processRefund(testCase.refund);
  const expected = testCase.expected;

  // Compare all fields
  const fields: (keyof ProcessedRefund)[] = [
    "refund_id",
    "refund_gid",
    "total_refunded_amount",
    "refund_product_amount",
    "refund_shipping_amount",
    "is_amount_valid",
    "refund_type",
    "return_amount",
    "cancellation_amount",
    "has_returns",
    "has_cancellations",
  ];

  for (const field of fields) {
    if (actual[field] !== expected[field]) {
      errors.push(
        `${field}: expected ${JSON.stringify(expected[field])}, got ${JSON.stringify(actual[field])}`
      );
    }
  }

  // Special check for amount_discrepancy (allow small tolerance)
  if (Math.abs(actual.amount_discrepancy - expected.amount_discrepancy) > 0.01) {
    errors.push(
      `amount_discrepancy: expected ${expected.amount_discrepancy}, got ${actual.amount_discrepancy}`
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
  console.log("Refund Logic Unit Tests (SR05)");
  console.log("=".repeat(60));
  console.log();

  console.log(`Running ${testCases.length} test cases\n`);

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
