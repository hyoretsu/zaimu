variable "name_prefix" {
  type        = string
  description = "Resource name prefix, e.g. zaimu-beta."
}

variable "lambda_bundle" {
  type        = string
  description = "Path to backend/out/lambda/webhooks/index.mjs (produced by `bun run export`)."
}

variable "secret_env" {
  type        = map(string)
  sensitive   = true
  default     = {}
  description = "Secret environment variables of the function (e.g. POLP_WEBHOOK_SECRET). They end up in the state: keep it in an encrypted bucket."
}

variable "alarm_topic_arns" {
  type    = list(string)
  default = []
}

variable "visibility_timeout_seconds" {
  type    = number
  default = 120
}

variable "max_receive_count" {
  type    = number
  default = 5
}

variable "max_message_age_seconds" {
  type    = number
  default = 900
}
