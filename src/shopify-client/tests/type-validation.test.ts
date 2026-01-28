/**
 * Type Validation Tests
 *
 * Validates that mock data conforms to TypeScript type definitions.
 * Ensures type definitions match expected Shopify API response structure.
 */

import * as fs from "fs";
import * as path from "path";
import type {
  LineItem,
  MoneyV2,
  SellingPlanAllocation,
  SellingPlanBillingPolicy,
} from "../src/types/order";

// ============================================
// Type Guards
// ============================================

function isMoneyV2(obj: unknown): obj is MoneyV2 {
  if (typeof obj !== "object" || obj === null) return false;
  const money = obj as Record<string, unknown>;
  return (
    typeof money.amount === "string" &&
    typeof money.currencyCode === "string"
  );
}

function isMoneyBag(obj: unknown): obj is { shopMoney: MoneyV2 } {
  if (typeof obj !== "object" || obj === null) return false;
  const bag = obj as Record<string, unknown>;
  return isMoneyV2(bag.shopMoney);
}

function isSellingPlanBillingPolicy(obj: unknown): obj is SellingPlanBillingPolicy {
  if (typeof obj !== "object" || obj === null) return false;
  const policy = obj as Record<string, unknown>;
  const validIntervals = ["DAY", "WEEK", "MONTH", "YEAR"];
  return (
    validIntervals.includes(policy.interval as string) &&
    typeof policy.intervalCount === "number"
  );
}

function isSellingPlanAllocation(obj: unknown): obj is SellingPlanAllocation {
  if (typeof obj !== "object" || obj === null) return false;
  const allocation = obj as Record<string, unknown>;

  // sellingPlan is required
  if (typeof allocation.sellingPlan !== "object" || allocation.sellingPlan === null) {
    return false;
  }

  const sellingPlan = allocation.sellingPlan as Record<string, unknown>;
  if (typeof sellingPlan.id !== "string" || typeof sellingPlan.name !== "string") {
    return false;
  }

  // billingPolicy is optional but if present must be valid
  if (sellingPlan.billingPolicy !== undefined && sellingPlan.billingPolicy !== null) {
    if (!isSellingPlanBillingPolicy(sellingPlan.billingPolicy)) {
      return false;
    }
  }

  return true;
}

function isLineItem(obj: unknown): obj is LineItem {
  if (typeof obj !== "object" || obj === null) return false;
  const li = obj as Record<string, unknown>;

  // Required fields
  if (typeof li.id !== "string") return false;
  if (typeof li.title !== "string") return false;
  if (typeof li.quantity !== "number") return false;

  // MoneyBag fields
  if (!isMoneyBag(li.originalTotalSet)) return false;
  if (!isMoneyBag(li.discountedTotalSet)) return false;

  // sellingPlanAllocation can be null or valid allocation
  if (li.sellingPlanAllocation !== null) {
    if (!isSellingPlanAllocation(li.sellingPlanAllocation)) return false;
  }

  return true;
}

// ============================================
// Validation Functions
// ============================================

interface ValidationResult {
  valid: boolean;
  errors: string[];
}

function validateLineItem(lineItem: unknown, path: string): ValidationResult {
  const errors: string[] = [];

  if (!isLineItem(lineItem)) {
    errors.push(`${path}: Invalid LineItem structure`);
    return { valid: false, errors };
  }

  const li = lineItem as LineItem;

  // Validate MoneyV2 amounts are valid numbers
  const originalAmount = parseFloat(li.originalTotalSet.shopMoney.amount);
  if (isNaN(originalAmount)) {
    errors.push(`${path}.originalTotalSet: Invalid amount "${li.originalTotalSet.shopMoney.amount}"`);
  }

  const discountedAmount = parseFloat(li.discountedTotalSet.shopMoney.amount);
  if (isNaN(discountedAmount)) {
    errors.push(`${path}.discountedTotalSet: Invalid amount "${li.discountedTotalSet.shopMoney.amount}"`);
  }

  // Validate sellingPlanAllocation if present
  if (li.sellingPlanAllocation) {
    const allocation = li.sellingPlanAllocation;

    // Check priceAdjustments positions are valid
    if (allocation.priceAdjustments) {
      allocation.priceAdjustments.forEach((adj, i) => {
        if (typeof adj.position !== "number" || adj.position < 1) {
          errors.push(`${path}.sellingPlanAllocation.priceAdjustments[${i}]: Invalid position ${adj.position}`);
        }
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

function validateOrder(order: unknown, testCaseId: string): ValidationResult {
  const errors: string[] = [];
  const basePath = `[${testCaseId}]`;

  if (typeof order !== "object" || order === null) {
    errors.push(`${basePath}: Order is not an object`);
    return { valid: false, errors };
  }

  const o = order as Record<string, unknown>;

  // Validate required string fields
  const requiredStrings = ["id", "name"];
  requiredStrings.forEach((field) => {
    if (typeof o[field] !== "string") {
      errors.push(`${basePath}.${field}: Expected string, got ${typeof o[field]}`);
    }
  });

  // Validate MoneyBag fields
  const moneyFields = [
    "totalPriceSet",
    "currentTotalPriceSet",
    "currentSubtotalPriceSet",
    "currentTotalDiscountsSet",
    "currentTotalTaxSet",
  ];
  moneyFields.forEach((field) => {
    if (!isMoneyBag(o[field])) {
      errors.push(`${basePath}.${field}: Invalid MoneyBag structure`);
    }
  });

  // Validate lineItems
  const lineItems = o.lineItems as { edges: Array<{ node: unknown }> } | undefined;
  if (!lineItems?.edges) {
    errors.push(`${basePath}.lineItems: Missing edges array`);
  } else {
    lineItems.edges.forEach((edge, i) => {
      const result = validateLineItem(edge.node, `${basePath}.lineItems[${i}]`);
      errors.push(...result.errors);
    });
  }

  return { valid: errors.length === 0, errors };
}

// ============================================
// Main Test Runner
// ============================================

interface TestCase {
  id: string;
  description: string;
  order: unknown;
  expected: unknown;
}

async function main() {
  console.log("=".repeat(60));
  console.log("Type Validation Tests");
  console.log("=".repeat(60));
  console.log();

  // Load mock data
  const fixturesPath = path.join(__dirname, "fixtures", "mock-orders.json");
  const mockData = JSON.parse(fs.readFileSync(fixturesPath, "utf-8"));
  const testCases: TestCase[] = mockData.testCases;

  console.log(`Validating ${testCases.length} test cases against type definitions\n`);

  let totalErrors = 0;

  for (const testCase of testCases) {
    const result = validateOrder(testCase.order, testCase.id);

    if (result.valid) {
      console.log(`✅ PASS | ${testCase.id}: ${testCase.description}`);
    } else {
      console.log(`❌ FAIL | ${testCase.id}: ${testCase.description}`);
      result.errors.forEach((err) => console.log(`       └─ ${err}`));
      totalErrors += result.errors.length;
    }
  }

  // Summary
  console.log();
  console.log("=".repeat(60));
  const passed = testCases.filter((tc) => validateOrder(tc.order, tc.id).valid).length;
  const failed = testCases.length - passed;
  console.log(`Results: ${passed} passed, ${failed} failed (${totalErrors} total errors)`);
  console.log("=".repeat(60));

  if (totalErrors > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Type validation failed:", err);
  process.exit(1);
});
