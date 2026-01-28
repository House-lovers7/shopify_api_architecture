import { LogSeverity } from "@shopify/shopify-api";
import dotenv from "dotenv";

dotenv.config();

export interface ShopifyConfig {
  shopDomain: string;
  accessToken: string;
  apiVersion: string;
  apiSecretKey: string;
  logLevel: LogSeverity;
}

export interface RateLimitConfig {
  maxPointsPerSecond: number;
  bucketSize: number;
  retryAttempts: number;
  retryDelayMs: number;
}

const parseLogLevel = (level: string | undefined): LogSeverity => {
  const validLevels: LogSeverity[] = [
    LogSeverity.Debug,
    LogSeverity.Info,
    LogSeverity.Warning,
    LogSeverity.Error,
  ];
  const parsed = Number(level);
  if (!isNaN(parsed) && validLevels.includes(parsed)) {
    return parsed;
  }
  return LogSeverity.Warning;
};

export const shopifyConfig: ShopifyConfig = {
  shopDomain: process.env.SHOPIFY_SHOP_DOMAIN || "",
  accessToken: process.env.SHOPIFY_ACCESS_TOKEN || "",
  apiVersion: process.env.SHOPIFY_API_VERSION || "2025-07",
  apiSecretKey: process.env.SHOPIFY_API_SECRET_KEY || "",
  logLevel: parseLogLevel(process.env.SHOPIFY_LOG_LEVEL),
};

export const rateLimitConfig: RateLimitConfig = {
  maxPointsPerSecond: 50,
  bucketSize: 2000, // Standard plan. Plus = 20000
  retryAttempts: 3,
  retryDelayMs: 1000,
};

export function validateConfig(config: ShopifyConfig): void {
  const required: (keyof ShopifyConfig)[] = [
    "shopDomain",
    "accessToken",
    "apiVersion",
  ];

  const missing = required.filter((key) => !config[key]);

  if (missing.length > 0) {
    throw new Error(
      `Missing required configuration: ${missing.join(", ")}. ` +
        `Please set the corresponding environment variables.`
    );
  }
}
