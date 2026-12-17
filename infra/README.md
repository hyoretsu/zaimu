# Infrastructure (OpenTofu)

Cloud resources that are not Kubernetes manifests. Kubernetes and Argo CD stay in `deploy/` (the Argo CD
`Application`s point at `deploy/overlays/*`). Delivery rules: [`docs/development/cd.md`](../docs/development/cd.md#infrastructure-opentofu).

- `modules/webhook-edge`: SQS queue + DLQ, Lambda (bundle from `bun run export`), Function URL, IAM, alarms.
- `envs/beta`, `envs/stable`: one state each, calling the modules.

Local, read-only check (never apply from a laptop):

```sh
bun run export --cwd backend            # builds backend/out/lambda/webhooks/index.mjs
cd infra/envs/beta
tofu init -backend=false && tofu validate
```
