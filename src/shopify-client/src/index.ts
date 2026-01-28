/**
 * Shopify API Client for Medallion Architecture
 *
 * This module provides:
 * - GraphQL client with automatic rate limiting
 * - Bulk Operations for large data extraction
 * - JSONL parsing for Bronze layer ingestion
 * - Webhook signature verification
 */

export { ShopifyClient, getShopifyClient, type GraphQLResponse } from "./client.js";
export { shopifyConfig, rateLimitConfig, validateConfig } from "./config.js";
export { createLogger } from "./logger.js";

// Bulk Operations
export {
  BulkOperationExecutor,
  parseJsonlStream,
  parseJsonlFile,
  parseJsonlFromUrl,
  groupByParentId,
  reconstructOrders,
  ORDERS_BULK_QUERY,
  PRODUCTS_BULK_QUERY,
  CUSTOMERS_BULK_QUERY,
  buildOrdersQuery,
  type BulkOperation,
  type BulkOperationStatus,
  type ParsedRecord,
  type ParserOptions,
} from "./bulk-operations/index.js";

// Types
export type {
  ShopifyOrder,
  LineItem,
  Refund,
  RefundLineItem,
  Transaction,
  Customer,
  DiscountApplication,
  DiscountAllocation,
  MoneyV2,
  MoneyBag,
  BronzeOrderRecord,
  FinancialStatus,
  FulfillmentStatus,
  CancelReason,
} from "./types/order.js";
