import { createReadStream } from "fs";
import { createInterface } from "readline";
import { Readable } from "stream";
import { createLogger } from "../logger.js";

const logger = createLogger("BulkParser");

/**
 * JSONL Parser for Shopify Bulk Operations
 *
 * Shopify Bulk Operations return JSONL (JSON Lines) format where:
 * - Each line is a valid JSON object
 * - Parent-child relationships are indicated by __parentId field
 * - Objects are flattened but maintain references
 *
 * Example JSONL structure:
 * {"id":"gid://shopify/Order/123","name":"#1001",...}
 * {"id":"gid://shopify/LineItem/456","__parentId":"gid://shopify/Order/123",...}
 * {"id":"gid://shopify/Refund/789","__parentId":"gid://shopify/Order/123",...}
 */

export interface ParsedRecord {
  id: string;
  __parentId?: string;
  [key: string]: unknown;
}

export interface ParserOptions {
  /**
   * Maximum number of records to process (for testing/sampling)
   */
  limit?: number;

  /**
   * Callback for processing each record
   */
  onRecord?: (record: ParsedRecord) => void | Promise<void>;

  /**
   * Callback for progress updates
   */
  onProgress?: (count: number) => void;

  /**
   * Progress update interval (number of records)
   */
  progressInterval?: number;
}

/**
 * Parse a JSONL file stream line by line
 * Memory efficient - processes one line at a time
 */
export async function parseJsonlStream(
  stream: Readable,
  options: ParserOptions = {}
): Promise<ParsedRecord[]> {
  const { limit, onRecord, onProgress, progressInterval = 1000 } = options;
  const records: ParsedRecord[] = [];
  let count = 0;
  let errorCount = 0;

  const rl = createInterface({
    input: stream,
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;

    try {
      const record = JSON.parse(line) as ParsedRecord;

      if (onRecord) {
        await onRecord(record);
      } else {
        records.push(record);
      }

      count++;

      if (onProgress && count % progressInterval === 0) {
        onProgress(count);
      }

      if (limit && count >= limit) {
        logger.info(`Reached limit of ${limit} records`);
        break;
      }
    } catch (error) {
      errorCount++;
      logger.warn(`Failed to parse line ${count + 1}: ${line.substring(0, 100)}...`);
    }
  }

  logger.info(`Parsed ${count} records (${errorCount} errors)`);
  return records;
}

/**
 * Parse a local JSONL file
 */
export async function parseJsonlFile(
  filePath: string,
  options: ParserOptions = {}
): Promise<ParsedRecord[]> {
  const stream = createReadStream(filePath, { encoding: "utf-8" });
  return parseJsonlStream(stream, options);
}

/**
 * Download and parse JSONL from a URL (for Bulk Operation results)
 */
export async function parseJsonlFromUrl(
  url: string,
  options: ParserOptions = {}
): Promise<ParsedRecord[]> {
  logger.info(`Downloading JSONL from: ${url}`);

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download JSONL: ${response.status} ${response.statusText}`);
  }

  if (!response.body) {
    throw new Error("Response body is null");
  }

  // Convert web stream to Node.js readable stream
  const reader = response.body.getReader();
  const stream = new Readable({
    async read() {
      const { done, value } = await reader.read();
      if (done) {
        this.push(null);
      } else {
        this.push(Buffer.from(value));
      }
    },
  });

  return parseJsonlStream(stream, options);
}

/**
 * Group child records by their parent ID
 * Useful for reconstructing nested objects from flattened JSONL
 */
export function groupByParentId(
  records: ParsedRecord[]
): Map<string, ParsedRecord[]> {
  const groups = new Map<string, ParsedRecord[]>();

  for (const record of records) {
    const parentId = record.__parentId;
    if (parentId) {
      const existing = groups.get(parentId) || [];
      existing.push(record);
      groups.set(parentId, existing);
    }
  }

  return groups;
}

/**
 * Reconstruct nested order structure from flat JSONL records
 */
export function reconstructOrders(records: ParsedRecord[]): ParsedRecord[] {
  const orders: ParsedRecord[] = [];
  const childrenByParent = groupByParentId(records);

  for (const record of records) {
    // Top-level orders don't have __parentId
    if (!record.__parentId && record.id?.includes("/Order/")) {
      const children = childrenByParent.get(record.id) || [];

      // Group children by type
      const lineItems = children.filter((c) => c.id?.toString().includes("/LineItem/"));
      const refunds = children.filter((c) => c.id?.toString().includes("/Refund/"));

      orders.push({
        ...record,
        lineItems,
        refunds,
      });
    }
  }

  return orders;
}
