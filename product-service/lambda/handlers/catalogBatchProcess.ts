import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import type { SQSHandler, SQSRecord } from "aws-lambda";
import { randomUUID } from "node:crypto";
import { parseCatalogItemMessage } from "../lib/parseCatalogItemMessage";
import { createProductTransactional } from "../lib/productDb";
import type { AvailableProduct } from "../types/product";

const snsClient = new SNSClient({});

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

export interface CatalogBatchDeps {
  createProduct: typeof createProductTransactional;
  publishCreated: (product: AvailableProduct) => Promise<void>;
  generateId: () => string;
}

async function publishProductCreated(product: AvailableProduct): Promise<void> {
  const topicArn = requireEnv("CREATE_PRODUCT_TOPIC_ARN");
  await snsClient.send(
    new PublishCommand({
      TopicArn: topicArn,
      Subject: "Product created from catalog import",
      Message: JSON.stringify(product),
      MessageAttributes: {
        price: {
          DataType: "Number",
          StringValue: String(product.price),
        },
      },
    })
  );
}

export async function processCatalogRecord(
  record: SQSRecord,
  deps: CatalogBatchDeps
): Promise<void> {
  const parsed = parseCatalogItemMessage(record.body);
  if (!parsed.ok) {
    console.error(
      JSON.stringify({
        messageId: record.messageId,
        error: parsed.message,
      })
    );
    return;
  }

  const id = parsed.item.id ?? deps.generateId();
  const created = await deps.createProduct(parsed.item.data, id);
  await deps.publishCreated(created);
}

export async function processCatalogRecords(
  records: SQSRecord[],
  deps: CatalogBatchDeps
): Promise<void> {
  for (const record of records) {
    try {
      await processCatalogRecord(record, deps);
    } catch (error) {
      console.error(
        JSON.stringify({
          messageId: record.messageId,
          error: error instanceof Error ? error.message : String(error),
        })
      );
    }
  }
}

export const handler: SQSHandler = async (event) => {
  await processCatalogRecords(event.Records, {
    createProduct: createProductTransactional,
    publishCreated: publishProductCreated,
    generateId: randomUUID,
  });
};
