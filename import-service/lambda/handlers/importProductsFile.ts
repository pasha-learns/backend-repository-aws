import { basename } from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";

const client = new S3Client({});
const URL_EXPIRY_SECONDS = 300;

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const bucket = process.env.IMPORT_BUCKET_NAME;
  if (!bucket) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Missing IMPORT_BUCKET_NAME" })
    };
  }

  const raw = event.queryStringParameters?.name;
  if (!raw?.trim()) {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Missing required query parameter: name" })
    };
  }

  const fileName = basename(raw.trim());
  if (!fileName || fileName === "." || fileName === "..") {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Invalid name" })
    };
  }

  const key = `uploaded/${fileName}`;
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key
  });

  const url = await getSignedUrl(client, command, { expiresIn: URL_EXPIRY_SECONDS });

  return {
    statusCode: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: url
  };
};
