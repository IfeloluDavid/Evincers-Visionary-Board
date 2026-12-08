// Bundles the Lambdas: dist/index.mjs (API), dist/reminders.mjs (scheduled emails), dist/preSignup.mjs (Cognito hook). The DynamoDB, SES and Cognito SDK clients ship with the
// nodejs22.x Lambda runtime, so they are left external to keep the zip small.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });

await build({
  entryPoints: { index: 'src/lambda.ts', reminders: 'src/remindersLambda.ts', preSignup: 'src/preSignup.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // Clients that ship with the Lambda runtime stay external. The S3 client and presigner are bundled: they are
  // only used for file uploads, and bundling avoids depending on the runtime's copy.
  external: [
    '@aws-sdk/client-dynamodb',
    '@aws-sdk/lib-dynamodb',
    '@aws-sdk/client-sesv2',
    '@aws-sdk/client-cognito-identity-provider',
  ],
  // Some bundled dependencies still call require(); give the ES-module bundle a working one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  sourcemap: true,
  logLevel: 'info',
});
