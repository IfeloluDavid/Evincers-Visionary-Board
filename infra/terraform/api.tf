# ---------------------------------------------------------------- Lambda

# Build the bundle first:  (cd backend && npm ci && npm run build)
data "archive_file" "api" {
  type        = "zip"
  source_dir  = "${path.module}/../../backend/dist"
  output_path = "${path.module}/.build/api.zip"
  excludes    = ["*.map"]
}

resource "aws_cloudwatch_log_group" "api_lambda" {
  name              = "/aws/lambda/${local.name}-api"
  retention_in_days = var.log_retention_days
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "api" {
  name               = "${local.name}-api"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "api_logs" {
  role       = aws_iam_role.api.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Least privilege: only the operations the API uses, only on this table.
data "aws_iam_policy_document" "api_data" {
  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem", # voting: all-or-nothing claim and ballot transactions
      "dynamodb:DeleteItem",
      "dynamodb:Query",
      "dynamodb:BatchWriteItem",
    ]
    resources = [
      aws_dynamodb_table.main.arn,
      "${aws_dynamodb_table.main.arn}/index/*",
    ]
  }

  # Grant documents: the API signs short-lived upload forms and download links, and checks a file arrived.
  statement {
    actions   = ["s3:PutObject", "s3:GetObject"]
    resources = ["${aws_s3_bucket.uploads.arn}/grants/*"]
  }
  statement {
    actions   = ["s3:ListBucket"] # lets "does this file exist?" answer 404 instead of 403
    resources = [aws_s3_bucket.uploads.arn]
  }
}

resource "aws_iam_role_policy" "api_data" {
  name   = "dynamodb"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api_data.json
}

resource "aws_lambda_function" "api" {
  function_name = "${local.name}-api"
  role          = aws_iam_role.api.arn
  runtime       = "nodejs22.x"
  architectures = ["arm64"]
  handler       = "index.handler"
  memory_size   = 256
  timeout       = 10

  filename         = data.archive_file.api.output_path
  source_code_hash = data.archive_file.api.output_base64sha256

  environment {
    variables = {
      TABLE_NAME        = aws_dynamodb_table.main.name
      REMINDERS_ENABLED = var.reminder_from_email != "" ? "true" : "false"
      UPLOADS_BUCKET    = aws_s3_bucket.uploads.id
      ADMIN_EMAILS      = var.admin_emails
      GRANT_OPENS       = var.grant_opens
      GRANT_CLOSES      = var.grant_closes
      GRANT_EDITS_CLOSE = var.grant_edits_close
      VOTING_OPENS      = var.voting_opens
      VOTING_CLOSES     = var.voting_closes
      VOTE_SECRET       = random_password.vote_secret.result
    }
  }

  depends_on = [aws_cloudwatch_log_group.api_lambda, aws_iam_role_policy_attachment.api_logs]
}

# ------------------------------------------------------------ API Gateway

locals {
  # Keep in sync with the router table in backend/src/handler.ts.
  api_routes = [
    "GET /visions",
    "POST /visions",
    "GET /visions/{id}",
    "PATCH /visions/{id}",
    "DELETE /visions/{id}",
    "POST /visions/{id}/steps",
    "PATCH /visions/{id}/steps/{stepId}",
    "DELETE /visions/{id}/steps/{stepId}",
    "GET /steps/upcoming",
    "GET /community",
    "GET /me",
    "PATCH /me",
    "GET /journey",
    "GET /gratitude",
    "POST /gratitude",
    "DELETE /gratitude/{id}",
    "GET /grants/config",
    "GET /grants/mine",
    "PUT /grants/mine",
    "POST /grants/uploads",
    "GET /admin/grants",
    "GET /admin/grants/{userId}",
    "PUT /admin/grants/{userId}/review",
    "PATCH /admin/grants/{userId}",
    "GET /admin/awards",
    "GET /admin/voters",
    "POST /admin/voters",
    "PATCH /admin/voters/{phone}",
    "DELETE /admin/voters/{phone}",
    "GET /admin/guests",
    "POST /admin/guests",
    "POST /admin/guests/import",
    "PATCH /admin/guests/{code}",
    "DELETE /admin/guests/{code}",
    "POST /admin/checkin",
  ]
}

resource "aws_apigatewayv2_api" "http" {
  name          = local.name
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = local.cors_origins
    allow_methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
    allow_headers = ["authorization", "content-type"]
    max_age       = 3600
  }
}

# API Gateway verifies the Cognito ID token (signature, expiry, issuer, audience)
# before the Lambda is ever invoked.
resource "aws_apigatewayv2_authorizer" "cognito" {
  api_id           = aws_apigatewayv2_api.http.id
  name             = "cognito"
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]

  jwt_configuration {
    audience = [aws_cognito_user_pool_client.web.id]
    issuer   = "https://${aws_cognito_user_pool.main.endpoint}"
  }
}

resource "aws_apigatewayv2_integration" "lambda" {
  api_id                 = aws_apigatewayv2_api.http.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "api" {
  for_each = toset(local.api_routes)

  api_id             = aws_apigatewayv2_api.http.id
  route_key          = each.value
  target             = "integrations/${aws_apigatewayv2_integration.lambda.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.cognito.id
}

# Voting needs only a phone number on the voters' list, so these three routes are open to anyone (no sign-in).
# Keep in sync with publicRoutes in backend/src/handler.ts. Everything else above requires a Cognito token.
locals {
  public_routes = [
    "GET /public/awards",
    "POST /public/awards/check",
    "POST /public/awards/vote",
    "POST /public/tickets/find",
    "GET /public/tickets/{code}",
  ]
}

resource "aws_apigatewayv2_route" "public" {
  for_each = toset(local.public_routes)

  api_id             = aws_apigatewayv2_api.http.id
  route_key          = each.value
  target             = "integrations/${aws_apigatewayv2_integration.lambda.id}"
  authorization_type = "NONE"
}

# Secret used to hash voters' phone numbers (so a ballot cannot be traced back) and callers' IP addresses.
resource "random_password" "vote_secret" {
  length  = 48
  special = false
}

resource "aws_cloudwatch_log_group" "api_access" {
  name              = "/aws/apigateway/${local.name}"
  retention_in_days = var.log_retention_days
}

resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.http.id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_burst_limit = 50
    throttling_rate_limit  = 25
  }

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_access.arn
    format = jsonencode({
      requestId = "$context.requestId"
      ip        = "$context.identity.sourceIp"
      time      = "$context.requestTime"
      route     = "$context.routeKey"
      status    = "$context.status"
      latencyMs = "$context.responseLatency"
      authError = "$context.authorizer.error"
    })
  }
}

resource "aws_lambda_permission" "apigw" {
  statement_id  = "AllowHttpApiInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}
