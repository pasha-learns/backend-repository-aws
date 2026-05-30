export function encodeS3CopySource(bucket: string, key: string): string {
  return `${bucket}/${key.split("/").map((segment) => encodeURIComponent(segment)).join("/")}`;
}
