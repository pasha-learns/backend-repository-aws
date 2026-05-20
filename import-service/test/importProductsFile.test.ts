import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from "aws-lambda";
import { handler as importProductsFileHandler } from "../lambda/handlers/importProductsFile";

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn()
}));

const { getSignedUrl } = jest.requireMock("@aws-sdk/s3-request-presigner") as {
  getSignedUrl: jest.Mock;
};

describe("importProductsFile", () => {
  const originalBucket = process.env.IMPORT_BUCKET_NAME;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.IMPORT_BUCKET_NAME = "test-bucket";
    getSignedUrl.mockResolvedValue("https://example-presigned-url.test/put");
  });

  afterAll(() => {
    process.env.IMPORT_BUCKET_NAME = originalBucket;
  });

  test("returns 400 when name query parameter is missing", async () => {
    const event = { queryStringParameters: undefined } as unknown as APIGatewayProxyEventV2;
    const result = (await importProductsFileHandler(event, {} as never)) as APIGatewayProxyResultV2;
    expect(result).toMatchObject({ statusCode: 400 });
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  test("returns plain-text presigned URL with basename-only key uploaded/", async () => {
    const event = {
      queryStringParameters: { name: "../../evil.csv" }
    } as unknown as APIGatewayProxyEventV2;
    const result = (await importProductsFileHandler(event, {} as never)) as APIGatewayProxyResultV2;
    expect(result.statusCode).toBe(200);
    expect(result.headers?.["Content-Type"] ?? result.headers?.["content-type"]).toContain(
      "text/plain"
    );
    expect(result.body).toBe("https://example-presigned-url.test/put");
    expect(getSignedUrl).toHaveBeenCalled();
    const cmd = getSignedUrl.mock.calls[0]?.[1] as { input: { Bucket?: string; Key?: string } };
    expect(cmd.input.Bucket).toBe("test-bucket");
    expect(cmd.input.Key).toBe("uploaded/evil.csv");
  });
});
