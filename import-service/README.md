# Import Service (AWS CDK)

Lambdas:

- **importProductsFile** — HTTP `GET /import?name=` returns a plain-text presigned **PutObject** URL for key `uploaded/${name}`.
- **importFileParser** — Triggered by **S3 `ObjectCreated`** under prefix **`uploaded/`**. Streams the object through **csv-parser**, logs each row to CloudWatch, then copies the object to **`parsed/`** and deletes it from **`uploaded/`**.

## Prerequisites

Create an S3 bucket in the AWS Console and use objects under logical prefixes **`uploaded/`** and **`parsed/`** (create by uploading).

## Deploy

From this directory:

```bash
npm install
npx cdk bootstrap aws://ACCOUNT/REGION   # once per account/region
npx cdk deploy -c importBucketName=YOUR_BUCKET_NAME
```

Stack output **ImportHttpApiUrl** is the API base URL. The SPA **import** API path should be **`${ImportHttpApiUrl}/import`** (same pattern as other RS School frontend env vars).

## Synth without deploying

```bash
npx cdk synth -c importBucketName=YOUR_BUCKET_NAME
```
