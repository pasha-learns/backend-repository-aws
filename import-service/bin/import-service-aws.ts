#!/usr/bin/env node
import * as cdk from "aws-cdk-lib/core";
import { ImportServiceAwsStack } from "../lib/import-service-aws-stack";

const app = new cdk.App();
new ImportServiceAwsStack(app, "ImportServiceAwsStack", {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION
  }
});
