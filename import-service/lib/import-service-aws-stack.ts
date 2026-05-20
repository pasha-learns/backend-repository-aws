import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as iam from "aws-cdk-lib/aws-iam";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3n from "aws-cdk-lib/aws-s3-notifications";
import {
  AwsCustomResource,
  AwsCustomResourcePolicy,
  PhysicalResourceId
} from "aws-cdk-lib/custom-resources";
import type { Construct } from "constructs";

export class ImportServiceAwsStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const bucketName = this.node.tryGetContext("importBucketName") as string | undefined;
    if (!bucketName?.trim()) {
      throw new Error(
        'CDK context "importBucketName" is required (create the bucket in the console with uploaded/, then deploy with -c importBucketName=your-bucket-name).'
      );
    }

    const trimmedBucketName = bucketName.trim();
    const bucket = s3.Bucket.fromBucketName(this, "ImportBucket", trimmedBucketName);
    const bucketArn = bucket.bucketArn;

    const importBucketCorsRule = {
      AllowedHeaders: ["*"],
      AllowedMethods: ["PUT", "GET", "HEAD"],
      AllowedOrigins: ["*"],
      ExposeHeaders: ["ETag"],
      MaxAgeSeconds: 3000
    };

    new AwsCustomResource(this, "ImportBucketCors", {
      onCreate: {
        service: "S3",
        action: "putBucketCors",
        parameters: {
          Bucket: trimmedBucketName,
          CORSConfiguration: { CORSRules: [importBucketCorsRule] }
        },
        physicalResourceId: PhysicalResourceId.of(`${trimmedBucketName}-cors`)
      },
      onUpdate: {
        service: "S3",
        action: "putBucketCors",
        parameters: {
          Bucket: trimmedBucketName,
          CORSConfiguration: { CORSRules: [importBucketCorsRule] }
        },
        physicalResourceId: PhysicalResourceId.of(`${trimmedBucketName}-cors`)
      },
      policy: AwsCustomResourcePolicy.fromSdkCalls({
        resources: [bucketArn]
      })
    });

    const lambdaEnv: Record<string, string> = {
      IMPORT_BUCKET_NAME: trimmedBucketName,
      AWS_NODEJS_CONNECTION_REUSE_ENABLED: "1"
    };

    const importProductsFile = new NodejsFunction(this, "ImportProductsFile", {
      runtime: Runtime.NODEJS_22_X,
      entry: path.join(__dirname, "..", "lambda", "handlers", "importProductsFile.ts"),
      handler: "handler",
      environment: lambdaEnv,
      bundling: {
        minify: true,
        sourceMap: true
      }
    });

    importProductsFile.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:PutObject"],
        resources: [`${bucketArn}/uploaded/*`]
      })
    );

    const importFileParser = new NodejsFunction(this, "ImportFileParser", {
      runtime: Runtime.NODEJS_22_X,
      entry: path.join(__dirname, "..", "lambda", "handlers", "importFileParser.ts"),
      handler: "handler",
      environment: lambdaEnv,
      bundling: {
        minify: true,
        sourceMap: true
      },
      timeout: cdk.Duration.seconds(60)
    });

    importFileParser.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
        resources: [`${bucketArn}/uploaded/*`, `${bucketArn}/parsed/*`]
      })
    );

    bucket.addEventNotification(
      s3.EventType.OBJECT_CREATED,
      new s3n.LambdaDestination(importFileParser),
      { prefix: "uploaded/" }
    );

    const httpApi = new apigwv2.HttpApi(this, "ImportHttpApi", {
      apiName: `${this.stackName}-import-api`,
      description: "Import service: presigned S3 uploads (uploaded/) and CSV parsing",
      corsPreflight: {
        allowHeaders: ["Content-Type"],
        allowMethods: [apigwv2.CorsHttpMethod.GET, apigwv2.CorsHttpMethod.OPTIONS],
        allowOrigins: ["*"],
        maxAge: cdk.Duration.days(1)
      },
      createDefaultStage: true
    });

    httpApi.addRoutes({
      path: "/import",
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration("ImportProductsFileIntegration", importProductsFile)
    });

    new cdk.CfnOutput(this, "ImportHttpApiUrl", {
      description: "Base URL for the import HTTP API (GET /import?name=file.csv)",
      value: httpApi.apiEndpoint,
      exportName: `${this.stackName}-HttpApiUrl`
    });
  }
}
