import { getShopifyClient } from "../client.js";
import { createLogger } from "../logger.js";

const logger = createLogger("BulkOperations");

export type BulkOperationStatus =
  | "CANCELED"
  | "CANCELING"
  | "COMPLETED"
  | "CREATED"
  | "EXPIRED"
  | "FAILED"
  | "RUNNING";

export interface BulkOperation {
  id: string;
  status: BulkOperationStatus;
  errorCode?: string;
  objectCount?: number;
  fileSize?: number;
  url?: string;
  partialDataUrl?: string;
  createdAt: string;
}

interface BulkOperationRunQueryResponse {
  bulkOperationRunQuery: {
    bulkOperation: BulkOperation | null;
    userErrors: Array<{
      field: string[];
      message: string;
    }>;
  };
}

interface CurrentBulkOperationResponse {
  currentBulkOperation: BulkOperation | null;
}

const RUN_BULK_OPERATION_MUTATION = `
mutation bulkOperationRunQuery($query: String!) {
  bulkOperationRunQuery(query: $query) {
    bulkOperation {
      id
      status
      createdAt
    }
    userErrors {
      field
      message
    }
  }
}
`;

const CURRENT_BULK_OPERATION_QUERY = `
query {
  currentBulkOperation {
    id
    status
    errorCode
    objectCount
    fileSize
    url
    partialDataUrl
    createdAt
  }
}
`;

const CANCEL_BULK_OPERATION_MUTATION = `
mutation {
  bulkOperationCancel(id: "%ID%") {
    bulkOperation {
      id
      status
    }
    userErrors {
      field
      message
    }
  }
}
`;

export class BulkOperationExecutor {
  private client = getShopifyClient();
  private pollIntervalMs: number;
  private maxWaitTimeMs: number;

  constructor(
    pollIntervalMs: number = 10000, // 10 seconds
    maxWaitTimeMs: number = 3600000 // 1 hour
  ) {
    this.pollIntervalMs = pollIntervalMs;
    this.maxWaitTimeMs = maxWaitTimeMs;
  }

  /**
   * Start a bulk operation and wait for completion
   * Returns the URL to download the JSONL file
   */
  async execute(query: string): Promise<string> {
    // Check if there's already a running operation
    const current = await this.getCurrentOperation();
    if (current && ["CREATED", "RUNNING"].includes(current.status)) {
      logger.warn(
        `Bulk operation already in progress: ${current.id} (${current.status})`
      );
      throw new Error(
        `A bulk operation is already running. Please wait or cancel it first.`
      );
    }

    // Start the operation
    const operation = await this.startOperation(query);
    logger.info(`Started bulk operation: ${operation.id}`);

    // Poll until completion
    const completedOperation = await this.waitForCompletion(operation.id);

    if (completedOperation.status === "COMPLETED") {
      if (!completedOperation.url) {
        throw new Error("Bulk operation completed but no URL was returned");
      }
      logger.info(
        `Bulk operation completed. Objects: ${completedOperation.objectCount}, Size: ${completedOperation.fileSize} bytes`
      );
      return completedOperation.url;
    }

    throw new Error(
      `Bulk operation failed with status: ${completedOperation.status}, error: ${completedOperation.errorCode}`
    );
  }

  /**
   * Get the current bulk operation status
   */
  async getCurrentOperation(): Promise<BulkOperation | null> {
    const response = await this.client.query<CurrentBulkOperationResponse>(
      CURRENT_BULK_OPERATION_QUERY
    );

    if (response.errors?.length) {
      throw new Error(
        `Failed to get current bulk operation: ${response.errors[0].message}`
      );
    }

    return response.data?.currentBulkOperation || null;
  }

  /**
   * Cancel the current bulk operation
   */
  async cancelCurrentOperation(): Promise<void> {
    const current = await this.getCurrentOperation();
    if (!current) {
      logger.info("No bulk operation to cancel");
      return;
    }

    const mutation = CANCEL_BULK_OPERATION_MUTATION.replace("%ID%", current.id);
    await this.client.mutate(mutation);
    logger.info(`Cancelled bulk operation: ${current.id}`);
  }

  private async startOperation(query: string): Promise<BulkOperation> {
    const response = await this.client.mutate<BulkOperationRunQueryResponse>(
      RUN_BULK_OPERATION_MUTATION,
      { query }
    );

    if (response.errors?.length) {
      throw new Error(
        `Failed to start bulk operation: ${response.errors[0].message}`
      );
    }

    const result = response.data?.bulkOperationRunQuery;
    if (result?.userErrors?.length) {
      throw new Error(
        `Bulk operation user error: ${result.userErrors[0].message}`
      );
    }

    if (!result?.bulkOperation) {
      throw new Error("Failed to start bulk operation: no operation returned");
    }

    return result.bulkOperation;
  }

  private async waitForCompletion(operationId: string): Promise<BulkOperation> {
    const startTime = Date.now();

    while (Date.now() - startTime < this.maxWaitTimeMs) {
      await this.sleep(this.pollIntervalMs);

      const operation = await this.getCurrentOperation();
      if (!operation || operation.id !== operationId) {
        throw new Error(`Bulk operation ${operationId} not found`);
      }

      logger.debug(
        `Bulk operation status: ${operation.status}, objects: ${operation.objectCount || 0}`
      );

      if (["COMPLETED", "FAILED", "CANCELED", "EXPIRED"].includes(operation.status)) {
        return operation;
      }
    }

    throw new Error(
      `Bulk operation timed out after ${this.maxWaitTimeMs / 1000} seconds`
    );
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
