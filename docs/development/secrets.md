# Secrets (SOPS + age)

Every secret of staging, production and the GitHub workflows is committed **encrypted** with
[SOPS](https://github.com/getsops/sops) and [age](https://github.com/FiloSottile/age). Plaintext never enters the
repository: the pre-commit validator rejects `.env` files, `*.dec.*` files and `*.enc.*` files that are not SOPS
output, and agents cannot write `*.enc.*` or `*.dec.*` (`scripts/agent-hooks/block-generated-edits.ts`).

## Files

| File                                                | Consumer                                      | Decrypted by                | age recipients    |
| --------------------------------------------------- | --------------------------------------------- | --------------------------- | ----------------- |
| `infra/kubernetes/overlays/staging/secret.enc.yaml` | Secret `zaimu-env`, namespace `zaimu-staging` | sops-secrets-operator       | personal, staging |
| `infra/kubernetes/overlays/prod/secret.enc.yaml`    | Secret `zaimu-env`, namespace `zaimu-prod`    | sops-secrets-operator       | personal, prod    |
| `infra/compose/production.enc.env`                  | `compose.production.yaml` (`.env`)            | `sops exec-env` on the host | personal, prod    |
| `.github/secrets/beta.enc.yaml`                     | beta/CI workflows                             | `.github/actions/sops-env`  | personal, staging |
| `.github/secrets/stable.enc.yaml`                   | stable workflows                              | `.github/actions/sops-env`  | personal, prod    |

`.sops.yaml` maps each path to its recipients. The private keys live **outside** the repository:
`~/.config/sops/age/{personal,staging,prod}.txt` (back them up offline: losing a key means losing every file it
can decrypt). `~/.config/sops/age/keys.txt` is what `sops` reads by default; keep the keys you work with in it.
Keys are classic X25519 (`age-keygen -pq=false`): the operator's embedded SOPS does not read post-quantum recipients.

## Everyday use

```sh
sops infra/kubernetes/overlays/staging/secret.enc.yaml   # edit in $EDITOR, re-encrypted on save
sops decrypt .github/secrets/beta.enc.yaml | less          # read only; never redirect to a file in the repository
sops set .github/secrets/beta.enc.yaml '["GRAFANA_TOKEN"]' '"value"'
```

- The Kubernetes files are a `SopsSecret` (`isindir.github.com/v1alpha3`); only `spec.secretTemplates` is encrypted
  (`encrypted_suffix: Templates`), so names and namespaces stay reviewable. Add a key under `stringData`.
- `.github/secrets/*.enc.yaml` hold flat string values. Empty values are skipped by the action, which keeps optional
  features off (Grafana sync, desktop updater, iOS signing). Binary material (keystore, `.p12`, provisioning profile)
  goes in as base64, exactly like the old GitHub secrets.
- Adding a recipient: edit `.sops.yaml`, then `sops updatekeys <file>` on every file of the rule. Rotating a value
  that a removed recipient could read means changing the value itself, not only the recipients.

## Kubernetes (sops-secrets-operator)

`infra/kubernetes/argocd/sops-operator.yaml` installs the operator (Helm chart pinned) into namespace
`sops-operator`; `overlays/*/secret.enc.yaml` is a regular resource of each overlay, so Argo CD applies the
`SopsSecret` and the operator creates `zaimu-env`. The Deployments, the worker and the PreSync migrate Job keep reading
`envFrom: zaimu-env`.

One-time bootstrap (by a person; nothing here is automated):

1. Create the key Secret. Staging and prod run in the same cluster, so the operator holds both keys:

    ```sh
    kubectl create namespace sops-operator
    cat ~/.config/sops/age/staging.txt ~/.config/sops/age/prod.txt |
      kubectl -n sops-operator create secret generic sops-age-keys --from-file=keys.txt=/dev/stdin
    ```

2. `kubectl apply -f infra/kubernetes/argocd/project.yaml -f infra/kubernetes/argocd/sops-operator.yaml`.
3. Fill the real values: `sops infra/kubernetes/overlays/<env>/secret.enc.yaml`, commit, push.
4. Migrating from the hand-made Secret: delete `zaimu-env` right before the first sync (running pods keep their
   loaded environment). The PreSync migrate Job runs before the `SopsSecret` exists on the first sync, so create the
   Secret first with `argocd app sync zaimu-<env> --resource isindir.github.com:SopsSecret:zaimu-env`, then sync normally.
   The same applies to a brand-new namespace.

The isolation between staging and prod is at the repository and CI level; inside the cluster the operator can decrypt
both. Do not commit the `SopsSecret` with empty required values to an environment that is already running: the operator
would replace the working Secret with them.

## Compose (production host)

`compose.production.yaml` reads `env_file: .env`, and `sops exec-env` would only set the environment of the compose CLI,
not of the containers, so decrypt to the file for the deploy and delete it afterwards:

```sh
export SOPS_AGE_KEY_FILE=/path/to/prod.txt
(umask 077 && sops decrypt --output .env infra/compose/production.enc.env)
docker compose -f compose.production.yaml pull && docker compose -f compose.production.yaml up -d
shred -u .env
```

The host needs `sops` and the `prod` age key. `.env` is gitignored.

## GitHub Actions

`.github/actions/sops-env` installs a pinned, checksum-verified SOPS, decrypts `.github/secrets/<channel>.enc.yaml`,
masks every value and exports the non-empty ones to the following steps. The only secrets left in GitHub for this are
`SOPS_AGE_KEY_BETA` (contents of `staging.txt`) and `SOPS_AGE_KEY_STABLE` (contents of `prod.txt`).

| Workflow                                                      | Channel                                                                 |
| ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `beta.yml` images, `grafana-dashboards.yml`, `infra.yml` beta | `beta`                                                                  |
| `apps.yml`                                                    | `inputs.channel` (`beta` or `stable`), including the Google Play upload |
| `infra.yml` stable                                            | `stable`                                                                |

Not migrated, because they are needed before any decryption or are issued by GitHub: `GITHUB_TOKEN`, the OIDC role,
`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY` (written by `infra/cloud/bootstrap`), and every `vars.*`.
Never call the action from a `pull_request` workflow that runs fork code. The Google Play environments
(`google-play-beta`, `google-play-production`) still gate the upload job by reviewers; only the service account JSON moved.
To change a value that a workflow needs, edit the encrypted file in a normal commit; secrets are read from the commit
the workflow runs on.
