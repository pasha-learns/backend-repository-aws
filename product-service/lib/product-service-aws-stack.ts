import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { SqsEventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subs from "aws-cdk-lib/aws-sns-subscriptions";
import * as sqs from "aws-cdk-lib/aws-sqs";
import type { Construct } from "constructs";

const lambdaEnv = (
  productsTableName: string,
  stocksTableName: string
): Record<string, string> => ({
  PRODUCTS_TABLE_NAME: productsTableName,
  STOCKS_TABLE_NAME: stocksTableName,
  AWS_NODEJS_CONNECTION_REUSE_ENABLED: "1",
});

export class ProductServiceAwsStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const productsTableName =
      (this.node.tryGetContext("productsTableName") as string | undefined) ??
      "products";
    const stocksTableName =
      (this.node.tryGetContext("stocksTableName") as string | undefined) ??
      "stocks";

    const notificationEmail = this.node.tryGetContext(
      "notificationEmail"
    ) as string | undefined;
    if (!notificationEmail?.trim()) {
      throw new Error(
        'CDK context "notificationEmail" is required (deploy with -c notificationEmail=you@example.com).'
      );
    }

    const highPriceNotificationEmail =
      (
        this.node.tryGetContext("highPriceNotificationEmail") as
          | string
          | undefined
      )?.trim() ?? notificationEmail.trim();

    const productsTable = dynamodb.Table.fromTableName(
      this,
      "ProductsTable",
      productsTableName
    );
    const stocksTable = dynamodb.Table.fromTableName(
      this,
      "StocksTable",
      stocksTableName
    );

    const sharedEnv = lambdaEnv(productsTableName, stocksTableName);

    const catalogItemsQueue = new sqs.Queue(this, "CatalogItemsQueue", {
      queueName: "catalogItemsQueue",
    });

    const createProductTopic = new sns.Topic(this, "CreateProductTopic", {
      topicName: "createProductTopic",
    });

    const lowPriceEmail = notificationEmail.trim();
    const highPriceEmail = highPriceNotificationEmail.trim();

    if (lowPriceEmail === highPriceEmail) {
      createProductTopic.addSubscription(new subs.EmailSubscription(lowPriceEmail));
    } else {
      createProductTopic.addSubscription(
        new subs.EmailSubscription(lowPriceEmail, {
          filterPolicy: {
            price: sns.SubscriptionFilter.numericFilter({ lessThan: 100 }),
          },
        })
      );

      createProductTopic.addSubscription(
        new subs.EmailSubscription(highPriceEmail, {
          filterPolicy: {
            price: sns.SubscriptionFilter.numericFilter({
              greaterThanOrEqualTo: 100,
            }),
          },
        })
      );
    }

    const getProductsList = new NodejsFunction(this, "GetProductsList", {
      runtime: Runtime.NODEJS_22_X,
      entry: path.join(
        __dirname,
        "..",
        "lambda",
        "handlers",
        "getProductsList.ts"
      ),
      handler: "handler",
      environment: sharedEnv,
      bundling: {
        minify: true,
        sourceMap: true,
      },
    });

    const getProductsById = new NodejsFunction(this, "GetProductsById", {
      runtime: Runtime.NODEJS_22_X,
      entry: path.join(
        __dirname,
        "..",
        "lambda",
        "handlers",
        "getProductsById.ts"
      ),
      handler: "handler",
      environment: sharedEnv,
      bundling: {
        minify: true,
        sourceMap: true,
      },
    });

    const createProduct = new NodejsFunction(this, "CreateProduct", {
      runtime: Runtime.NODEJS_22_X,
      entry: path.join(
        __dirname,
        "..",
        "lambda",
        "handlers",
        "createProduct.ts"
      ),
      handler: "handler",
      environment: sharedEnv,
      bundling: {
        minify: true,
        sourceMap: true,
      },
    });

    const catalogBatchProcess = new NodejsFunction(this, "CatalogBatchProcess", {
      runtime: Runtime.NODEJS_22_X,
      entry: path.join(
        __dirname,
        "..",
        "lambda",
        "handlers",
        "catalogBatchProcess.ts"
      ),
      handler: "handler",
      environment: {
        ...sharedEnv,
        CREATE_PRODUCT_TOPIC_ARN: createProductTopic.topicArn,
      },
      bundling: {
        minify: true,
        sourceMap: true,
      },
    });

    catalogBatchProcess.addEventSource(
      new SqsEventSource(catalogItemsQueue, { batchSize: 5 })
    );

    productsTable.grantReadData(getProductsList);
    stocksTable.grantReadData(getProductsList);
    productsTable.grantReadData(getProductsById);
    stocksTable.grantReadData(getProductsById);
    productsTable.grantReadWriteData(createProduct);
    stocksTable.grantReadWriteData(createProduct);
    productsTable.grantReadWriteData(catalogBatchProcess);
    stocksTable.grantReadWriteData(catalogBatchProcess);
    catalogItemsQueue.grantConsumeMessages(catalogBatchProcess);
    createProductTopic.grantPublish(catalogBatchProcess);

    const httpApi = new apigwv2.HttpApi(this, "ProductHttpApi", {
      apiName: `${this.stackName}-product-api`,
      description: "Product service: DynamoDB-backed products and stocks",
      corsPreflight: {
        allowHeaders: ["Content-Type"],
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowOrigins: ["*"],
        maxAge: cdk.Duration.days(1),
      },
      createDefaultStage: true,
    });

    httpApi.addRoutes({
      path: "/products",
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        "ProductsListIntegration",
        getProductsList
      ),
    });

    httpApi.addRoutes({
      path: "/products/{productId}",
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        "ProductByIdIntegration",
        getProductsById
      ),
    });

    httpApi.addRoutes({
      path: "/products",
      methods: [apigwv2.HttpMethod.POST],
      integration: new HttpLambdaIntegration(
        "CreateProductIntegration",
        createProduct
      ),
    });

    new cdk.CfnOutput(this, "ProductHttpApiUrl", {
      description: "Base URL for the product HTTP API",
      value: httpApi.apiEndpoint,
      exportName: `${this.stackName}-HttpApiUrl`,
    });

    new cdk.CfnOutput(this, "CatalogItemsQueueUrl", {
      description: "SQS queue URL for catalog import messages",
      value: catalogItemsQueue.queueUrl,
      exportName: `${this.stackName}-CatalogItemsQueueUrl`,
    });

    new cdk.CfnOutput(this, "CreateProductTopicArn", {
      description: "SNS topic ARN for product creation notifications",
      value: createProductTopic.topicArn,
      exportName: `${this.stackName}-CreateProductTopicArn`,
    });
  }
}
