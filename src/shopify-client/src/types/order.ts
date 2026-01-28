/**
 * Shopify Order types for Bronze layer ingestion
 * Based on GraphQL Admin API 2025-07
 */

export interface MoneyV2 {
  amount: string;
  currencyCode: string;
}

export interface MoneyBag {
  shopMoney: MoneyV2;
  presentmentMoney?: MoneyV2;
}

export interface TaxLine {
  title: string;
  rate: number;
  priceSet: MoneyBag;
}

export interface ShippingLine {
  title: string;
  originalPriceSet: MoneyBag;
  discountedPriceSet: MoneyBag;
  taxLines: TaxLine[];
}

export interface DiscountAllocation {
  allocatedAmountSet: MoneyBag;
  discountApplication: DiscountApplication;
}

export interface DiscountApplication {
  allocationMethod: "ACROSS" | "EACH" | "ONE";
  targetSelection: "ALL" | "ENTITLED" | "EXPLICIT";
  targetType: "LINE_ITEM" | "SHIPPING_LINE";
  value: MoneyV2 | { percentage: number };
  code?: string; // DiscountCodeApplication
  title?: string; // ManualDiscountApplication, AutomaticDiscountApplication
}

/**
 * Selling Plan Billing Policy
 * Defines the recurring billing schedule for subscription orders
 */
export interface SellingPlanBillingPolicy {
  interval: "DAY" | "WEEK" | "MONTH" | "YEAR";
  intervalCount: number;
  minCycles?: number;
  maxCycles?: number;
}

/**
 * Price Adjustment for subscription pricing
 * position=1 indicates first purchase, position>1 indicates recurring
 */
export interface SellingPlanPriceAdjustment {
  position: number;
  adjustmentValue: MoneyV2 | { percentage: number };
}

/**
 * Selling Plan Allocation - linked to LineItem
 * Contains subscription plan details and pricing adjustments
 */
export interface SellingPlanAllocation {
  sellingPlan: {
    id: string;
    name: string;
    billingPolicy?: SellingPlanBillingPolicy;
  };
  checkoutChargeAmount?: MoneyV2;
  priceAdjustments?: SellingPlanPriceAdjustment[];
}

export interface ProductVariant {
  id: string;
  sku: string | null;
  barcode: string | null;
  product: {
    id: string;
    vendor: string;
    productType: string;
  };
}

export interface LineItem {
  id: string;
  title: string;
  sku: string | null;
  quantity: number;
  originalTotalSet: MoneyBag;
  discountedTotalSet: MoneyBag;
  discountAllocations: DiscountAllocation[];
  sellingPlanAllocation: SellingPlanAllocation | null;
  variant: ProductVariant | null;
}

export interface RefundLineItem {
  lineItem: { id: string };
  quantity: number;
  subtotalSet: MoneyBag;
  restockType: "CANCEL" | "RETURN" | "NO_RESTOCK" | "LEGACY_RESTOCK";
}

export interface RefundShippingLine {
  subtotalAmountSet: MoneyBag;
}

export interface TransactionFee {
  amount: MoneyV2;
  type: string;
}

export interface Transaction {
  id: string;
  kind:
    | "AUTHORIZATION"
    | "CAPTURE"
    | "CHANGE"
    | "EMV_AUTHORIZATION"
    | "REFUND"
    | "SALE"
    | "SUGGESTED_REFUND"
    | "VOID";
  status: "AWAITING_RESPONSE" | "ERROR" | "FAILURE" | "PENDING" | "SUCCESS";
  amountSet: MoneyBag;
  fees: TransactionFee[];
  gateway: string;
}

export interface Refund {
  id: string;
  createdAt: string;
  note: string | null;
  totalRefundedSet: MoneyBag;
  refundLineItems: { edges: Array<{ node: RefundLineItem }> };
  refundShippingLines: { edges: Array<{ node: RefundShippingLine }> };
}

export type MarketingState = "NOT_SUBSCRIBED" | "PENDING" | "SUBSCRIBED" | "UNSUBSCRIBED";

export interface MarketingConsent {
  marketingState: MarketingState;
  marketingOptInLevel?: "CONFIRMED_OPT_IN" | "SINGLE_OPT_IN" | "UNKNOWN";
  consentUpdatedAt?: string;
}

export interface Customer {
  id: string;
  email: string | null;
  firstName?: string;
  lastName?: string;
  phone?: string;
  createdAt?: string;
  updatedAt?: string;
  state?: "DECLINED" | "DISABLED" | "ENABLED" | "INVITED";
  emailMarketingConsent: MarketingConsent | null;
  smsMarketingConsent?: MarketingConsent | null;
  tags: string[];
  ordersCount?: number;
  totalSpent?: string;
}

export type FinancialStatus =
  | "AUTHORIZED"
  | "EXPIRED"
  | "PAID"
  | "PARTIALLY_PAID"
  | "PARTIALLY_REFUNDED"
  | "PENDING"
  | "REFUNDED"
  | "VOIDED";

export type FulfillmentStatus =
  | "FULFILLED"
  | "IN_PROGRESS"
  | "ON_HOLD"
  | "OPEN"
  | "PARTIALLY_FULFILLED"
  | "PENDING_FULFILLMENT"
  | "RESTOCKED"
  | "SCHEDULED"
  | "UNFULFILLED";

export type CancelReason =
  | "CUSTOMER"
  | "DECLINED"
  | "FRAUD"
  | "INVENTORY"
  | "OTHER"
  | "STAFF";

export interface ShopifyOrder {
  id: string;
  legacyResourceId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  cancelReason: CancelReason | null;
  displayFinancialStatus: FinancialStatus;
  displayFulfillmentStatus: FulfillmentStatus;

  // SR01: Sales amounts
  totalPriceSet: MoneyBag;
  currentTotalPriceSet: MoneyBag;
  currentSubtotalPriceSet: MoneyBag;
  currentTotalDiscountsSet: MoneyBag;
  currentTotalTaxSet: MoneyBag;

  // SR03: Shipping
  currentShippingPriceSet: MoneyBag;
  shippingLines: { edges: Array<{ node: ShippingLine }> };

  // SR02: Discounts
  discountCode: string | null;
  discountCodes: string[];
  discountApplications: { edges: Array<{ node: DiscountApplication }> };

  // Line items
  lineItems: { edges: Array<{ node: LineItem }> };

  // SR05: Refunds
  refunds: Refund[];

  // Transactions
  transactions: Transaction[];

  // Customer
  customer: Customer | null;
}

/**
 * Bronze layer record format
 */
export interface BronzeOrderRecord {
  shopify_order_id: string;
  shopify_order_gid: string;
  order_name: string;
  raw_json: string;
  _loaded_at: string;
  _source: "bulk_operation" | "webhook" | "api";
}

// ============================================
// Subscription Contract Types
// ============================================

export type SubscriptionContractStatus =
  | "ACTIVE"
  | "PAUSED"
  | "CANCELLED"
  | "EXPIRED"
  | "FAILED";

export interface SubscriptionBillingPolicy {
  interval: "DAY" | "WEEK" | "MONTH" | "YEAR";
  intervalCount: number;
  minCycles?: number;
  maxCycles?: number;
}

export interface SubscriptionDeliveryPolicy {
  interval: "DAY" | "WEEK" | "MONTH" | "YEAR";
  intervalCount: number;
}

export interface SubscriptionLine {
  id: string;
  productId: string;
  variantId: string;
  quantity: number;
  currentPrice: MoneyV2;
  sellingPlanId: string;
  sellingPlanName: string;
}

export interface SubscriptionBillingAttempt {
  id: string;
  createdAt: string;
  completedAt: string | null;
  ready: boolean;
  errorMessage: string | null;
  order: { id: string; name: string } | null;
}

/**
 * Subscription Contract
 * Represents an active subscription agreement with a customer
 * Retrieved via SUBSCRIPTION_CONTRACTS_QUERY (not Bulk Operations)
 */
export interface SubscriptionContract {
  id: string;
  status: SubscriptionContractStatus;
  createdAt: string;
  updatedAt: string;
  nextBillingDate: string | null;
  currencyCode: string;
  customer: {
    id: string;
    email: string | null;
  };
  billingPolicy: SubscriptionBillingPolicy;
  deliveryPolicy: SubscriptionDeliveryPolicy;
  lines: { edges: Array<{ node: SubscriptionLine }> };
  orders: { edges: Array<{ node: { id: string; createdAt: string } }> };
  billingAttempts: { edges: Array<{ node: SubscriptionBillingAttempt }> };
}

// ============================================
// Selling Plan Group Types
// ============================================

export interface SellingPlanAnchor {
  day?: number;
  month?: number;
  type: "MONTHDAY" | "WEEKDAY" | "YEARDAY";
}

export interface SellingPlanPricingPolicy {
  adjustmentType: "FIXED_AMOUNT" | "PERCENTAGE" | "PRICE";
  adjustmentValue: MoneyV2 | { percentage: number };
  afterCycle?: number; // For recurring pricing policy
}

export interface SellingPlan {
  id: string;
  name: string;
  description: string | null;
  billingPolicy: {
    interval: "DAY" | "WEEK" | "MONTH" | "YEAR";
    intervalCount: number;
    minCycles?: number;
    maxCycles?: number;
    anchors?: SellingPlanAnchor[];
  } | null;
  deliveryPolicy: {
    interval: "DAY" | "WEEK" | "MONTH" | "YEAR";
    intervalCount: number;
  } | null;
  pricingPolicies: SellingPlanPricingPolicy[];
}

/**
 * Selling Plan Group
 * A collection of selling plans (subscription options) for products
 * Retrieved via SELLING_PLAN_GROUPS_QUERY (not Bulk Operations)
 */
export interface SellingPlanGroup {
  id: string;
  name: string;
  merchantCode: string | null;
  summary: string | null;
  sellingPlans: { edges: Array<{ node: SellingPlan }> };
}
