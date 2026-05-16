import type { GetObjectCommandOutput } from "@aws-sdk/client-s3";
import { Readable } from "node:stream";

export async function objectBodyToReadable(body: GetObjectCommandOutput["Body"]): Promise<Readable> {
  if (!body) {
    throw new Error("Empty S3 object body");
  }
  if (body instanceof Readable) {
    return body;
  }
  const webBody = body as { transformToWebStream(): ReadableStream };
  return Readable.fromWeb(webBody.transformToWebStream());
}
