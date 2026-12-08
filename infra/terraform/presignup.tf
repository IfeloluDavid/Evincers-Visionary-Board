# Skips the emailed confirmation code for new sign-ups (see backend/src/preSignup.ts for why, and the one exception:
# addresses in admin_emails are never auto-confirmed).

resource "aws_cloudwatch_log_group" "pre_signup" {
  name              = "/aws/lambda/${local.name}-presignup"
  retention_in_days = var.log_retention_days
}

resource "aws_iam_role" "pre_signup" {
  name               = "${local.name}-presignup"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

# Logging only: this function needs no access to any data.
resource "aws_iam_role_policy_attachment" "pre_signup_logs" {
  role       = aws_iam_role.pre_signup.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_lambda_function" "pre_signup" {
  function_name = "${local.name}-presignup"
  role          = aws_iam_role.pre_signup.arn
  runtime       = "nodejs22.x"
  architectures = ["arm64"]
  handler       = "preSignup.handler"
  memory_size   = 128
  timeout       = 5

  filename         = data.archive_file.api.output_path
  source_code_hash = data.archive_file.api.output_base64sha256

  environment {
    variables = {
      ADMIN_EMAILS = var.admin_emails
      AUTO_CONFIRM = var.auto_confirm_signups ? "true" : "false"
    }
  }

  depends_on = [aws_cloudwatch_log_group.pre_signup, aws_iam_role_policy_attachment.pre_signup_logs]
}

resource "aws_lambda_permission" "cognito_pre_signup" {
  statement_id  = "AllowCognitoPreSignUp"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.pre_signup.function_name
  principal     = "cognito-idp.amazonaws.com"
  source_arn    = aws_cognito_user_pool.main.arn
}
