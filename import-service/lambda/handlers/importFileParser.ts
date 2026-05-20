import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import type { S3Handler } from "aws-lambda";
import { encodeS3CopySource } from "../lib/encodeCopySource";
import { pipeCsvRows } from "../lib/parseCsvStream";
import { objectBodyToReadable } from "../lib/s3BodyReadable";

const client = new S3Client({});

export const handler: S3Handler = async (event) => {
  for (const record of event.Records) {
    const bucket = record.s3.bucket.name;
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
    if (!key.startsWith("uploaded/")) {
      continue;
    }

    const getOut = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const stream = await objectBodyToReadable(getOut.Body);

    await pipeCsvRows(stream, (row) => {
      console.log(JSON.stringify(row));
    });

    const relativeName = key.slice("uploaded/".length);
    const destKey = `parsed/${relativeName}`;

    await client.send(
      new CopyObjectCommand({
        Bucket: bucket,
        CopySource: encodeS3CopySource(bucket, key),
        Key: destKey
      })
    );

    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }
};
