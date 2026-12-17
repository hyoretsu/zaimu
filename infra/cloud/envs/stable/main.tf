terraform {
  required_version = ">= 1.8"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
  # State lives in a Cloudflare R2 bucket (created by hand). Bucket, credentials and endpoint come from CI:
  # `-backend-config=bucket=...`, `access_key`/`secret_key` and AWS_ENDPOINT_URL_S3.
  backend "s3" {
    key                         = "zaimu/%s/webhook-edge.tfstate"
    region                      = "auto"
    use_path_style              = true
    use_lockfile                = true
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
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
