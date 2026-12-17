terraform {
  required_version = ">= 1.8"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
  # Bucket and lock table are created once by hand; the values come from `-backend-config` in CI.
  backend "s3" {
    key = "zaimu/stable/webhook-edge.tfstate"
  }
}

variable "region" {
  type    = string
  default = "us-east-2"
}

variable "lambda_bundle" {
  type    = string
  default = "../../../../backend/out/lambda/webhooks/index.mjs"
}

variable "polp_webhook_secret" {
  type      = string
  sensitive = true
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { project = "zaimu", environment = "stable", managed-by = "opentofu" }
  }
}

module "webhook_edge" {
  source        = "../../modules/webhook-edge"
  name_prefix   = "zaimu-stable"
  lambda_bundle = var.lambda_bundle
  secret_env    = { POLP_WEBHOOK_SECRET = var.polp_webhook_secret }
}

output "function_url" { value = module.webhook_edge.function_url }
output "queue_url" { value = module.webhook_edge.queue_url }
output "consume_policy_arn" { value = module.webhook_edge.consume_policy_arn }
