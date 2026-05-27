import type { SQSRecord } from "aws-lambda";
import {
  processCatalogRecord,
  processCatalogRecords
} from "../lambda/handlers/catalogBatchProcess";
import type { AvailableProduct } from "../lambda/types/product";

function sqsRecord(body: string, messageId = "msg-1"): SQSRecord {
  return {
    messageId,
    receiptHandle: "handle",
    body,
    attributes: {
      ApproximateReceiveCount: "1",
      SentTimestamp: "0",
      SenderId: "sender",
      ApproximateFirstReceiveTimestamp: "0"
    },
    messageAttributes: {},
    md5OfBody: "md5",
    eventSource: "aws:sqs",
    eventSourceARN: "arn:aws:sqs:eu-west-1:123456789012:catalogItemsQueue",
    awsRegion: "eu-west-1"
  };
}

describe("catalogBatchProcess", () => {
  const createdProduct: AvailableProduct = {
    id: "1",
    title: "Test Product",
    description: "",
    price: 100,
    count: 5
  };

  test("processes record with CSV id and publishes SNS payload", async () => {
    const createProduct = jest.fn().mockResolvedValue(createdProduct);
    const publishCreated = jest.fn().mockResolvedValue(undefined);
    const generateId = jest.fn().mockReturnValue("generated-id");

    await processCatalogRecord(
      sqsRecord(
        JSON.stringify({
          id: "1",
          title: "Test Product",
          price: 100,
          count: 5
        })
      ),
      { createProduct, publishCreated, generateId }
    );

    expect(createProduct).toHaveBeenCalledWith(
      {
        title: "Test Product",
        description: "",
        price: 100,
        count: 5
      },
      "1"
    );
    expect(generateId).not.toHaveBeenCalled();
    expect(publishCreated).toHaveBeenCalledWith(createdProduct);
  });

  test("generates id when message has no id", async () => {
    const createProduct = jest.fn().mockResolvedValue({
      ...createdProduct,
      id: "generated-id"
    });
    const publishCreated = jest.fn().mockResolvedValue(undefined);
    const generateId = jest.fn().mockReturnValue("generated-id");

    await processCatalogRecord(
      sqsRecord(
        JSON.stringify({
          title: "Test Product",
          price: 100,
          count: 5
        })
      ),
      { createProduct, publishCreated, generateId }
    );

    expect(generateId).toHaveBeenCalled();
    expect(createProduct).toHaveBeenCalledWith(
      {
        title: "Test Product",
        description: "",
        price: 100,
        count: 5
      },
      "generated-id"
    );
  });

  test("continues processing valid records when one message is invalid", async () => {
    const createProduct = jest.fn().mockResolvedValue(createdProduct);
    const publishCreated = jest.fn().mockResolvedValue(undefined);
    const generateId = jest.fn().mockReturnValue("generated-id");
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

    await processCatalogRecords(
      [
        sqsRecord("not-json", "bad-msg"),
        sqsRecord(
          JSON.stringify({
            id: "2",
            title: "Second Item",
            price: 250,
            count: 12
          }),
          "good-msg"
        )
      ],
      { createProduct, publishCreated, generateId }
    );

    expect(createProduct).toHaveBeenCalledTimes(1);
    expect(publishCreated).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalled();

    consoleError.mockRestore();
  });
});

describe("catalogBatchProcess handler SNS publish", () => {
  beforeEach(() => {
    jest.resetModules();
  });

  test("publishes SNS message with price attribute", async () => {
    const mockSnsSend = jest.fn().mockResolvedValue({});
    jest.doMock("@aws-sdk/client-sns", () => ({
      SNSClient: jest.fn(() => ({ send: mockSnsSend })),
      PublishCommand: jest.fn((input: unknown) => input)
    }));

    jest.doMock("../lambda/lib/productDb", () => ({
      createProductTransactional: jest.fn().mockResolvedValue({
        id: "1",
        title: "Test Product",
        description: "",
        price: 100,
        count: 5
      })
    }));

    process.env.CREATE_PRODUCT_TOPIC_ARN =
      "arn:aws:sns:eu-west-1:123456789012:createProductTopic";

    const { handler } = await import("../lambda/handlers/catalogBatchProcess");

    await handler(
      {
        Records: [
          sqsRecord(
            JSON.stringify({
              id: "1",
              title: "Test Product",
              price: 100,
              count: 5
            })
          )
        ]
      },
      {} as never,
      () => undefined
    );

    expect(mockSnsSend).toHaveBeenCalledWith(
      expect.objectContaining({
        TopicArn: process.env.CREATE_PRODUCT_TOPIC_ARN,
        Subject: "Product created from catalog import",
        MessageAttributes: {
          price: {
            DataType: "Number",
            StringValue: "100"
          }
        }
      })
    );
  });
});
