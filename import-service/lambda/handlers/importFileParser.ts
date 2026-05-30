import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import type { S3Handler } from "aws-lambda";
import { encodeS3CopySource } from "../lib/encodeCopySource";
import { pipeCsvRows } from "../lib/parseCsvStream";
import { objectBodyToReadable } from "../lib/s3BodyReadable";

const s3Client = new S3Client({});
const sqsClient = new SQSClient({});

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

export const handler: S3Handler = async (event) => {
  const queueUrl = requireEnv("CATALOG_ITEMS_QUEUE_URL");

  for (const record of event.Records) {
    const bucket = record.s3.bucket.name;
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
    if (!key.startsWith("uploaded/")) {
      continue;
    }

    const getOut = await s3Client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key })
    );
    const stream = await objectBodyToReadable(getOut.Body);

    await pipeCsvRows(stream, async (row) => {
      const message: Record<string, string | number> = {
        title: row.title,
        price: Number(row.price)
      };

      if (row.id !== undefined && row.id !== "") {
        message.id = row.id;
      }

      if (row.count !== undefined && row.count !== "") {
        message.count = Number(row.count);
      }

      await sqsClient.send(
        new SendMessageCommand({
          QueueUrl: queueUrl,
          MessageBody: JSON.stringify(message)
        })
      );
    });

    const relativeName = key.slice("uploaded/".length);
    const destKey = `parsed/${relativeName}`;

    await s3Client.send(
      new CopyObjectCommand({
        Bucket: bucket,
        CopySource: encodeS3CopySource(bucket, key),
        Key: destKey
      })
    );

    await s3Client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }
};
