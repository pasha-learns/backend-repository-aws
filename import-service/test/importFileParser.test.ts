import type { S3Event } from "aws-lambda";
import { Readable } from "node:stream";
import { handler as importFileParserHandler } from "../lambda/handlers/importFileParser";

jest.mock("@aws-sdk/client-s3", () => {
  const send = jest.fn();
  return {
    __mockS3Send: send,
    S3Client: jest.fn(() => ({ send })),
    GetObjectCommand: jest.fn((input: unknown) => input),
    CopyObjectCommand: jest.fn((input: unknown) => input),
    DeleteObjectCommand: jest.fn((input: unknown) => input)
  };
});

jest.mock("@aws-sdk/client-sqs", () => {
  const send = jest.fn();
  return {
    __mockSqsSend: send,
    SQSClient: jest.fn(() => ({ send })),
    SendMessageCommand: jest.fn((input: unknown) => input)
  };
});

const { __mockS3Send: mockS3Send } = jest.requireMock("@aws-sdk/client-s3") as {
  __mockS3Send: jest.Mock;
};

const { __mockSqsSend: mockSqsSend } = jest.requireMock("@aws-sdk/client-sqs") as {
  __mockSqsSend: jest.Mock;
};

describe("importFileParser", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CATALOG_ITEMS_QUEUE_URL =
      "https://sqs.eu-west-1.amazonaws.com/123456789012/catalogItemsQueue";
  });

  test("sends CSV rows to SQS then copies to parsed and deletes uploaded object", async () => {
    const csvBody = Readable.from(Buffer.from("title,price\nBook,10\n"));

    mockS3Send
      .mockResolvedValueOnce({ Body: csvBody })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});

    mockSqsSend.mockResolvedValue({});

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

    expect(mockSqsSend).toHaveBeenCalledTimes(1);
    expect(mockSqsSend.mock.calls[0]?.[0]).toMatchObject({
      QueueUrl: process.env.CATALOG_ITEMS_QUEUE_URL,
      MessageBody: JSON.stringify({
        title: "Book",
        price: 10
      })
    });

    expect(mockS3Send.mock.calls.length).toBe(3);

    const copyArg = mockS3Send.mock.calls[1]?.[0];
    expect(copyArg).toMatchObject({
      Bucket: "bucket-one",
      Key: "parsed/products.csv",
      CopySource: "bucket-one/uploaded/products.csv"
    });

    const deleteArg = mockS3Send.mock.calls[2]?.[0];
    expect(deleteArg).toMatchObject({
      Bucket: "bucket-one",
      Key: "uploaded/products.csv"
    });
  });
});
