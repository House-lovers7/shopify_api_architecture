import crypto from "crypto";
import { shopifyConfig } from "../config.js";
import { createLogger } from "../logger.js";

const logger = createLogger("WebhookHandler");

export interface WebhookPayload {
  topic: string;
  shopDomain: string;
  body: unknown;
  webhookId: string;
  apiVersion: string;
}

export interface WebhookVerificationResult {
  valid: boolean;
  error?: string;
}

/**
 * Verify Shopify webhook signature using HMAC-SHA256
 *
 * Shopify sends the signature in the X-Shopify-Hmac-SHA256 header
 * The signature is a base64-encoded HMAC-SHA256 hash of the raw request body
 */
export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signature: string,
  secretKey?: string
): WebhookVerificationResult {
  const secret = secretKey || shopifyConfig.apiSecretKey;

  if (!secret) {
    return { valid: false, error: "API secret key not configured" };
  }

  if (!signature) {
    return { valid: false, error: "No signature provided" };
  }

  const hmac = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");

  const valid = crypto.timingSafeEqual(
    Buffer.from(hmac),
    Buffer.from(signature)
  );

  if (!valid) {
    logger.warn("Webhook signature verification failed");
    return { valid: false, error: "Invalid signature" };
  }

  return { valid: true };
}

/**
 * Extract webhook metadata from headers
 */
export function extractWebhookMetadata(headers: Record<string, string | undefined>): {
  topic: string;
  shopDomain: string;
  webhookId: string;
  apiVersion: string;
  signature: string;
} {
  return {
    topic: headers["x-shopify-topic"] || "",
    shopDomain: headers["x-shopify-shop-domain"] || "",
    webhookId: headers["x-shopify-webhook-id"] || "",
    apiVersion: headers["x-shopify-api-version"] || "",
    signature: headers["x-shopify-hmac-sha256"] || "",
  };
}

/**
 * Webhook topic handlers
 */
export type WebhookHandler = (payload: WebhookPayload) => Promise<void>;

const handlers: Map<string, WebhookHandler> = new Map();

export function registerWebhookHandler(topic: string, handler: WebhookHandler): void {
  handlers.set(topic, handler);
  logger.info(`Registered webhook handler for topic: ${topic}`);
}

export async function handleWebhook(payload: WebhookPayload): Promise<void> {
  const handler = handlers.get(payload.topic);

  if (!handler) {
    logger.warn(`No handler registered for webhook topic: ${payload.topic}`);
    return;
  }

  logger.info(`Processing webhook: ${payload.topic} (${payload.webhookId})`);

  try {
    await handler(payload);
    logger.info(`Successfully processed webhook: ${payload.webhookId}`);
  } catch (error) {
    logger.error(`Failed to process webhook ${payload.webhookId}: ${error}`);
    throw error;
  }
}

/**
 * Shopify webhook topics for order-related events
 */
export const WEBHOOK_TOPICS = {
  // Orders
  ORDERS_CREATE: "orders/create",
  ORDERS_UPDATED: "orders/updated",
  ORDERS_CANCELLED: "orders/cancelled",
  ORDERS_PAID: "orders/paid",
  ORDERS_FULFILLED: "orders/fulfilled",

  // Refunds
  REFUNDS_CREATE: "refunds/create",

  // Products
  PRODUCTS_CREATE: "products/create",
  PRODUCTS_UPDATE: "products/update",
  PRODUCTS_DELETE: "products/delete",

  // Customers
  CUSTOMERS_CREATE: "customers/create",
  CUSTOMERS_UPDATE: "customers/update",
  CUSTOMERS_DELETE: "customers/delete",
} as const;

export type WebhookTopic = (typeof WEBHOOK_TOPICS)[keyof typeof WEBHOOK_TOPICS];
