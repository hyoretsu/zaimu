# Applied by a person, from a laptop, with local state (see docs/development/cd.md). It creates what the
# `infra.yml` workflow needs in order to run, so the workflow must never apply it.
terraform {
  required_version = ">= 1.8"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 5.0" }
    github = { source = "integrations/github", version = "~> 6.0" }

    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.0" }
    local      = { source = "hashicorp/local", version = "~> 2.5" }
  }
}

variable "region" {
  type    = string
  default = "us-east-2"
}

variable "github_owner" {
  type    = string
  default = "hyoretsu"
}

variable "github_repository" {
  type    = string
  default = "zaimu"
}

variable "state_bucket" {
  type        = string
  description = "Name of the R2 bucket that holds the OpenTofu state (created here)."
}

variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account id; also forms the R2 endpoint."
}

variable "r2_permission_group_ids" {
  type        = list(string)
  description = "Cloudflare permission groups for the state token (default: Workers R2 Storage Write and Read)."
  default     = ["bf7481a1826f439697cb59a20b22293e", "b4992e1108244f5d8bfbd5744320c2e1"]
}

variable "credentials_file" {
  type        = string
  description = "Where the R2 S3 credentials are also written, so they can be recovered. Must be gitignored."
  default     = "../../../tmp/r2-credentials.env"
}

variable "stable_reviewer_ids" {
  type        = list(number)
  description = "GitHub user ids that approve `infra-stable` runs."
}

variable "name_prefix" {
  type    = string
  default = "zaimu"
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { project = "zaimu", managed-by = "opentofu-bootstrap" }
  }
}

provider "github" {
  owner = var.github_owner
}

# Authenticates through CLOUDFLARE_API_TOKEN (needs R2 edit and API token create permissions).
provider "cloudflare" {}

data "aws_caller_identity" "current" {}

locals {
  repo         = "${var.github_owner}/${var.github_repository}"
  environments = ["infra-plan", "infra-beta", "infra-stable"]
  account_id   = data.aws_caller_identity.current.account_id
  r2_endpoint  = "https://${var.cloudflare_account_id}.r2.cloudflarestorage.com"
}

resource "cloudflare_r2_bucket" "state" {
  account_id = var.cloudflare_account_id
  name       = var.state_bucket
}

# R2 derives its S3 credentials from an API token: access key id = token id, secret = sha256(token value).
resource "cloudflare_api_token" "state" {
  name = "${var.name_prefix}-tofu-state"
  policies = [{
    effect            = "allow"
    permission_groups = [for id in var.r2_permission_group_ids : { id = id }]
    resources = jsonencode({
      "com.cloudflare.api.account.${var.cloudflare_account_id}" = "*"
    })
  }]
}

locals {
  r2_access_key_id     = cloudflare_api_token.state.id
  r2_secret_access_key = sha256(cloudflare_api_token.state.value)
}

resource "github_actions_secret" "r2_access_key_id" {
  repository      = var.github_repository
  secret_name     = "R2_ACCESS_KEY_ID"
  plaintext_value = local.r2_access_key_id
}

resource "github_actions_secret" "r2_secret_access_key" {
  repository      = var.github_repository
  secret_name     = "R2_SECRET_ACCESS_KEY"
  plaintext_value = local.r2_secret_access_key
}

resource "local_sensitive_file" "r2_credentials" {
  filename        = "${path.module}/${var.credentials_file}"
  file_permission = "0600"
  content         = "R2_ACCESS_KEY_ID=${local.r2_access_key_id}\nR2_SECRET_ACCESS_KEY=${local.r2_secret_access_key}\n"
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = [for env in local.environments : "repo:${local.repo}:environment:${env}"]
    }
  }
}

resource "aws_iam_role" "infra" {
  name               = "${var.name_prefix}-infra"
  assume_role_policy = data.aws_iam_policy_document.trust.json
}

# Least privilege: only the services and `zaimu-*` names that modules/webhook-edge manages.
data "aws_iam_policy_document" "infra" {
  statement {
    actions   = ["sqs:*"]
    resources = ["arn:aws:sqs:*:${local.account_id}:${var.name_prefix}-*"]
  }
  statement {
    actions   = ["lambda:*"]
    resources = ["arn:aws:lambda:*:${local.account_id}:function:${var.name_prefix}-*"]
  }
  statement {
    actions = [
      "iam:CreateRole", "iam:DeleteRole", "iam:GetRole", "iam:UpdateRole", "iam:TagRole", "iam:UntagRole",
      "iam:PassRole", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole",
      "iam:PutRolePolicy", "iam:GetRolePolicy", "iam:DeleteRolePolicy",
      "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:UpdateAssumeRolePolicy",
    ]
    resources = ["arn:aws:iam::${local.account_id}:role/${var.name_prefix}-*-webhooks"]
  }
  statement {
    actions = [
      "iam:CreatePolicy", "iam:DeletePolicy", "iam:GetPolicy", "iam:GetPolicyVersion", "iam:ListPolicyVersions",
      "iam:CreatePolicyVersion", "iam:DeletePolicyVersion", "iam:TagPolicy", "iam:UntagPolicy",
    ]
    resources = ["arn:aws:iam::${local.account_id}:policy/${var.name_prefix}-*"]
  }
  statement {
    actions   = ["logs:*"]
    resources = ["arn:aws:logs:*:${local.account_id}:log-group:/aws/lambda/${var.name_prefix}-*"]
  }
  statement {
    actions   = ["logs:DescribeLogGroups", "logs:ListTagsForResource", "logs:ListTagsLogGroup"]
    resources = ["*"]
  }
  statement {
    actions   = ["cloudwatch:*Alarm*", "cloudwatch:ListTagsForResource", "cloudwatch:TagResource", "cloudwatch:UntagResource"]
    resources = ["arn:aws:cloudwatch:*:${local.account_id}:alarm:${var.name_prefix}-*"]
  }
}

resource "aws_iam_role_policy" "infra" {
  name   = "infra"
  role   = aws_iam_role.infra.id
  policy = data.aws_iam_policy_document.infra.json
}

data "github_repository" "this" {
  name = var.github_repository
}

resource "github_repository_environment" "plan" {
  repository  = data.github_repository.this.name
  environment = "infra-plan"
}

resource "github_repository_environment" "beta" {
  repository  = data.github_repository.this.name
  environment = "infra-beta"
}

resource "github_repository_environment" "stable" {
  repository  = data.github_repository.this.name
  environment = "infra-stable"
  reviewers {
    users = var.stable_reviewer_ids
  }
}

locals {
  actions_variables = {
    AWS_REGION        = var.region
    INFRA_ROLE_ARN    = aws_iam_role.infra.arn
    R2_ENDPOINT       = local.r2_endpoint
    TOFU_STATE_BUCKET = var.state_bucket
  }
}

resource "github_actions_variable" "this" {
  for_each      = local.actions_variables
  repository    = data.github_repository.this.name
  variable_name = each.key
  value         = each.value
}

output "role_arn" {
  value = aws_iam_role.infra.arn
}
