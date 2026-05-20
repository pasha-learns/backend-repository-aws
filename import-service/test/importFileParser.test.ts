import type { S3Event } from "aws-lambda";
import { Readable } from "node:stream";
import { handler as importFileParserHandler } from "../lambda/handlers/importFileParser";

jest.mock("@aws-sdk/client-s3", () => {
  const send = jest.fn();
  return {
    __mockSend: send,
    S3Client: jest.fn(() => ({ send })),
    GetObjectCommand: jest.fn((input: unknown) => input),
    CopyObjectCommand: jest.fn((input: unknown) => input),
    DeleteObjectCommand: jest.fn((input: unknown) => input)
  };
});

const { __mockSend: mockSend } = jest.requireMock("@aws-sdk/client-s3") as {
  __mockSend: jest.Mock;
};

describe("importFileParser", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("streams CSV rows to logs then copies to parsed and deletes uploaded object", async () => {
    const csvBody = Readable.from(Buffer.from("title,price\nBook,10\n"));

    mockSend
      .mockResolvedValueOnce({ Body: csvBody })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});

    const event: S3Event = {
      Records: [
        {
          eventVersion: "2.1",
          eventSource: "aws:s3",
          awsRegion: "eu-west-1",
          eventTime: "1970-01-01T00:00:00.000Z",
          eventName: "ObjectCreated:Put",
          userIdentity: { principalId: "TEST" },
          requestParameters: { sourceIPAddress: "127.0.0.1" },
          responseElements: {
            "x-amz-request-id": "r1",
            "x-amz-id-2": "id2"
          },
          s3: {
            s3SchemaVersion: "1.0",
            configurationId: "cfg",
            bucket: {
              name: "bucket-one",
              ownerIdentity: { principalId: "OWNER" },
              arn: "arn:aws:s3:::bucket-one"
            },
            object: {
              key: "uploaded/products.csv",
              size: 12,
              eTag: "etag",
              sequencer: "seq"
            }
          }
        }
      ]
    };

    await importFileParserHandler(event, {} as never);

    expect(console.log).toHaveBeenCalledWith(
      JSON.stringify({ title: "Book", price: "10" })
    );

    expect(mockSend.mock.calls.length).toBe(3);

    const copyArg = mockSend.mock.calls[1]?.[0];
    expect(copyArg).toMatchObject({
      Bucket: "bucket-one",
      Key: "parsed/products.csv",
      CopySource: "bucket-one/uploaded/products.csv"
    });

    const deleteArg = mockSend.mock.calls[2]?.[0];
    expect(deleteArg).toMatchObject({
      Bucket: "bucket-one",
      Key: "uploaded/products.csv"
    });
  });
});
