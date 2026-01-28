/**
 * AWS Lambda handler for Shopify Webhooks
 *
 * This function:
 * 1. Receives webhook from Shopify
 * 2. Verifies HMAC signature
 * 3. Returns 200 immediately (Shopify requires response within 10 seconds)
 * 4. Processes webhook asynchronously (e.g., write to SQS or directly to Bronze)
 *
 * Environment Variables:
 * - SHOPIFY_API_SECRET_KEY: For webhook signature verification
 * - BRONZE_QUEUE_URL: SQS queue URL for async processing
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import {
  verifyWebhookSignature,
  extractWebhookMetadata,
} from "../../../src/shopify-client/src/webhooks/handler.js";

// Type for the async processor (to be implemented based on your infrastructure)
type AsyncProcessor = (payload: {
  topic: string;
  shopDomain: string;
  webhookId: string;
  body: unknown;
  receivedAt: string;
}) => Promise<void>;

// Placeholder for async processing (implement based on your needs)
const processAsync: AsyncProcessor = async (payload) => {
  // Option 1: Send to SQS queue
  // await sqs.sendMessage({ QueueUrl: QUEUE_URL, MessageBody: JSON.stringify(payload) });

  // Option 2: Write directly to Bronze layer (Snowflake/S3)
  // await writeToBronze(payload);

  console.log("Processing webhook:", JSON.stringify(payload));
};

export async function handler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  const startTime = Date.now();

  try {
    // Extract metadata from headers
    const headers = normalizeHeaders(event.headers);
    const metadata = extractWebhookMetadata(headers);

    console.log(`Received webhook: ${metadata.topic} from ${metadata.shopDomain}`);

    // Verify signature
    const rawBody = event.body || "";
    const verification = verifyWebhookSignature(rawBody, metadata.signature);

    if (!verification.valid) {
      console.error(`Webhook verification failed: ${verification.error}`);
      return {
        statusCode: 401,
        body: JSON.stringify({ error: "Invalid signature" }),
      };
    }

    // Parse body
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      console.error("Failed to parse webhook body");
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Invalid JSON body" }),
      };
    }

    // Process asynchronously (fire and forget for immediate response)
    // In production, use SQS or Step Functions for reliability
    processAsync({
      topic: metadata.topic,
      shopDomain: metadata.shopDomain,
      webhookId: metadata.webhookId,
      body,
      receivedAt: new Date().toISOString(),
    }).catch((error) => {
      console.error("Async processing error:", error);
    });

    const processingTime = Date.now() - startTime;
    console.log(`Webhook acknowledged in ${processingTime}ms`);

    // Return 200 immediately (Shopify requirement: respond within 10 seconds)
    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        webhookId: metadata.webhookId,
        processingTime,
      }),
    };
  } catch (error) {
    console.error("Unexpected error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Internal server error" }),
    };
  }
}

/**
 * Normalize header keys to lowercase
 */
function normalizeHeaders(
  headers: Record<string, string | undefined>
): Record<string, string | undefined> {
  const normalized: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    normalized[key.toLowerCase()] = value;
  }
  return normalized;
}
