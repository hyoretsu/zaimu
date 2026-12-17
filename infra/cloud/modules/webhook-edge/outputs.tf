output "function_url" {
  value       = aws_lambda_function_url.webhooks.function_url
  description = "Register `<url>webhooks/polp` in the provider dashboard."
}

output "queue_url" {
  value       = aws_sqs_queue.main.url
  description = "WEBHOOK_QUEUE_URL of the worker."
}

output "consume_policy_arn" {
  value       = aws_iam_policy.consume.arn
  description = "Attach to the identity the worker runs as."
}
