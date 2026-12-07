import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { settingsFromEnv } from './core.js';
import { createDynamoStore } from './dynamoStore.js';
import { createS3Files } from './files.js';
import { handle } from './handler.js';

// Created once per cold start and reused across invocations.
const store = createDynamoStore(process.env.TABLE_NAME!);
const files = createS3Files(process.env.UPLOADS_BUCKET!);
const settings = settingsFromEnv();

export const handler = (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> =>
  handle(event, store, { files, settings });
