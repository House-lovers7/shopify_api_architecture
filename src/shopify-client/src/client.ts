import {
  shopifyApi,
  Session,
  ApiVersion,
} from "@shopify/shopify-api";
import "@shopify/shopify-api/adapters/node";
import { shopifyConfig, validateConfig, rateLimitConfig } from "./config.js";
import { createLogger } from "./logger.js";

const logger = createLogger("ShopifyClient");

export interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{
    message: string;
    locations?: Array<{ line: number; column: number }>;
    path?: string[];
    extensions?: {
      code: string;
      cost?: {
        requestedQueryCost: number;
        actualQueryCost: number;
        throttleStatus: {
          maximumAvailable: number;
          currentlyAvailable: number;
          restoreRate: number;
        };
      };
    };
  }>;
  extensions?: {
    cost: {
      requestedQueryCost: number;
      actualQueryCost: number;
      throttleStatus: {
        maximumAvailable: number;
        currentlyAvailable: number;
        restoreRate: number;
      };
    };
  };
}

export class ShopifyClient {
  private shopify: ReturnType<typeof shopifyApi>;
  private session: Session;
  private currentAvailablePoints: number;
  private lastRequestTime: number = 0;

  constructor() {
    validateConfig(shopifyConfig);

    this.shopify = shopifyApi({
      apiKey: "dummy", // Not needed for private apps with access token
      apiSecretKey: shopifyConfig.apiSecretKey,
      scopes: [],
      hostName: shopifyConfig.shopDomain,
      apiVersion: shopifyConfig.apiVersion as ApiVersion,
      isEmbeddedApp: false,
      logger: {
        level: shopifyConfig.logLevel,
      },
    });

    this.session = new Session({
      id: `${shopifyConfig.shopDomain}_session`,
      shop: shopifyConfig.shopDomain,
      state: "",
      isOnline: false,
      accessToken: shopifyConfig.accessToken,
    });

    this.currentAvailablePoints = rateLimitConfig.bucketSize;
  }

  /**
   * Execute a GraphQL query with automatic rate limit handling
   */
  async query<T>(
    query: string,
    variables?: Record<string, unknown>
  ): Promise<GraphQLResponse<T>> {
    await this.waitForRateLimit();

    const client = new this.shopify.clients.Graphql({ session: this.session });

    try {
      const response = await client.request<T>(query, {
        variables,
      });

      // Update rate limit tracking from response
      this.updateRateLimitFromResponse(response as GraphQLResponse<T>);

      return response as GraphQLResponse<T>;
    } catch (error) {
      if (this.isThrottleError(error)) {
        logger.warn("Rate limit hit, waiting before retry...");
        await this.sleep(rateLimitConfig.retryDelayMs);
        return this.query<T>(query, variables);
      }
      throw error;
    }
  }

  /**
   * Execute a GraphQL mutation
   */
  async mutate<T>(
    mutation: string,
    variables?: Record<string, unknown>
  ): Promise<GraphQLResponse<T>> {
    return this.query<T>(mutation, variables);
  }

  /**
   * Get current rate limit status
   */
  getRateLimitStatus(): {
    available: number;
    max: number;
    restoreRate: number;
  } {
    return {
      available: this.currentAvailablePoints,
      max: rateLimitConfig.bucketSize,
      restoreRate: rateLimitConfig.maxPointsPerSecond,
    };
  }

  private async waitForRateLimit(): Promise<void> {
    const now = Date.now();
    const elapsed = now - this.lastRequestTime;

    // Restore points based on time elapsed
    if (this.lastRequestTime > 0) {
      const restoredPoints =
        (elapsed / 1000) * rateLimitConfig.maxPointsPerSecond;
      this.currentAvailablePoints = Math.min(
        rateLimitConfig.bucketSize,
        this.currentAvailablePoints + restoredPoints
      );
    }

    // If we're low on points, wait
    if (this.currentAvailablePoints < 100) {
      const waitTime =
        ((100 - this.currentAvailablePoints) / rateLimitConfig.maxPointsPerSecond) *
        1000;
      logger.debug(`Waiting ${waitTime}ms for rate limit restoration`);
      await this.sleep(waitTime);
      this.currentAvailablePoints = 100;
    }

    this.lastRequestTime = Date.now();
  }

  private updateRateLimitFromResponse<T>(response: GraphQLResponse<T>): void {
    const cost = response.extensions?.cost;
    if (cost?.throttleStatus) {
      this.currentAvailablePoints = cost.throttleStatus.currentlyAvailable;
      logger.debug(
        `Rate limit status: ${this.currentAvailablePoints}/${cost.throttleStatus.maximumAvailable} points`
      );
    }
  }

  private isThrottleError(error: unknown): boolean {
    if (error instanceof Error) {
      return (
        error.message.includes("THROTTLED") ||
        error.message.includes("429") ||
        error.message.includes("rate limit")
      );
    }
    return false;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// Singleton instance
let clientInstance: ShopifyClient | null = null;

export function getShopifyClient(): ShopifyClient {
  if (!clientInstance) {
    clientInstance = new ShopifyClient();
  }
  return clientInstance;
}
