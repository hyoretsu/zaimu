# Continuous delivery

## Release channels

Everything merged to `main` is **beta**; only a version tag (`vX.Y.Z`) becomes **stable**.
Delivery is split by trigger, so each run only contains what applies to it:

| Workflow     | Trigger                                                    | Does                                                                                                                                             |
| ------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ci.yml`     | pull request, or called by `beta.yml`                      | checks (type-check, build, tests of the affected packages)                                                                                       |
| `beta.yml`   | push to `main`                                             | CI, then beta images and beta apps                                                                                                               |
| `stable.yml` | manual dispatch with `version` (`X.Y.Z`) on `main`         | verifies the commit's images and tests, commits and tags the release, promotes the images, then stable apps, then bumps the next patch on `main` |
| `apps.yml`   | called by the two above (`channel`, `platform`, `publish`) | plan, native builds, GitHub release, updater mirror, Google Play                                                                                 |

`beta.yml` runs CI first and publishes only if it passes (CI is called as a reusable workflow, so the checks run once per commit):

| Channel | Trigger                                                           | Images                                                                        | Apps                                                       | Google Play        |
| ------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------ |
| beta    | push to `main`, after CI                                          | `beta` and `sha-<commit>`                                                     | rolling `beta` prerelease, version `X.Y.Z-beta.<run>`      | `beta` track       |
| stable  | manual dispatch on a `main` commit that went through its beta run | the commit's `sha-<commit>` images retagged `stable` and `X.Y.Z` (no rebuild) | immutable `vX.Y.Z` release, rebuilt with the final version | `production` track |

There is no `latest` tag. Library packages never become container targets. No workflow
deploys containers to a server or runs database migrations: deploys are manual for now
(Argo CD on Kubernetes: see [Kubernetes and Argo CD](#kubernetes-and-argo-cd)) and production migrations run on the server through the `migrate` service
in `compose.production.yaml` (see [Migrations on deploy](#migrations-on-deploy)).

Releasing: wait for the main pipeline (the beta run) of the commit to release, then run
`gh workflow run stable.yml -f version=X.Y.Z` on `main`. The run first refuses a `main` commit without a
complete `sha-<commit>` image set (it never passed CI) or a version whose tag already exists, without waiting
for anything; then runs the integration and E2E tests; then
`.github/scripts/set-version.py` sets the version in the root and frontend `package.json`, `tauri.conf.json`,
the Tauri and push plugin `Cargo.toml` files and their `Cargo.lock` entries, and the release commit and `vX.Y.Z` tag are pushed to `main`
atomically (fast-forward only: a `main` that moved during the tests aborts before anything is published). The
images of the verified commit are retagged and the apps are built from the release commit. Re-run failed jobs
to retry; a version is never overwritten. The files always hold the **upcoming** release (beta builds are
`<it>-beta.<run>` and sort below it), so the final `bump` job moves them to the next patch.

### API URL per environment

The web image does not inline the API URL: the frontend reads `window.__APP_CONFIG__` from `/config.js`
(`frontend/src/lib/runtime-config.ts`), a plain file of constants (`apiUrl`, optional `cdnUrl`) that every deployment
provides, and falls back to the build-time `VITE_API_URL` / `VITE_CDN_URL`. The image ships an empty
`frontend/public/config.js`; without a value in production the app throws `apiUrl is not configured` instead of calling
`localhost`. `frontend/sws.toml` serves `/config.js` with `Cache-Control: no-cache` (scripts are otherwise cached for a
year), so a changed file takes effect on the next page load.

- **Kubernetes:** each overlay has a `config.js` turned into the `zaimu-frontend-config` ConfigMap by Kustomize
  (the name carries a content hash, so editing it rolls the frontend pods) and mounted at `/public/config.js`.
- **Compose:** `compose.production.yaml` bind-mounts `infra/compose/frontend-config.js`.

The same image therefore serves beta (staging backend) and stable (production backend) and stable still only retags.
Native apps cannot read a server file: `apps.yml` keeps inlining `VITE_API_URL`/`VITE_CDN_URL` and needs a build per
environment. A new key goes in `AppConfig` (`runtime-config.ts`) and in each environment's `config.js`.

## Migrations on deploy

`compose.production.yaml` defines a one-shot `migrate` service that uses the
backend image and runs `bun run migrate:deploy` from `packages/sql`. The `backend`
and `worker` services depend on it with `service_completed_successfully`, so they
start only after migrations succeed; a failed migration aborts `docker compose up`
and keeps the previous containers running. The command is whatever the SQL
package's `migrate:deploy` script does, so the compose file does not depend on a
specific migration tool. `IMAGE_TAG` selects the channel (`stable` by default, `beta` for
main builds); `BACKEND_IMAGE` and `FRONTEND_IMAGE` override the images, so pin them by digest
for real deploys. Deploy with
`docker compose -f compose.production.yaml pull && docker compose -f compose.production.yaml up -d`; the `.env` comes from
`sops decrypt --output .env infra/compose/production.enc.env` ([Secrets](secrets.md#compose-production-host)).

Migrations run before the new backend starts, so the previous version briefly serves
traffic against the new schema: keep migrations backward compatible (expand, then
contract in a later release).

## CI gate and images

CI (type-check and build of the affected packages) runs first on every
main push; unit tests run only in pull request CI (and in the pre-commit hook), never in CD. Integration and E2E
tests run only in the stable workflow, on every package, before the images are promoted. Backend and frontend are not built a second time by CI there, because their image builds
compile them. Only then do images publish; any CI failure publishes nothing. CI computes the affected
packages once, against the last successful CD run, and CD reuses that result.

Backend changes select API and worker; frontend changes select the web image. Turbo detects
transitive dependents. Manual dispatch (main only, after CI) selects `all`, `backend`, `worker` or
`frontend`. Builds run in parallel (maximum six), with separate layer caches per service/variant.
Images are built for `linux/amd64` and `linux/arm64` in one job, with arm64 emulated by QEMU (slower; there is no native runner). Built images receive `beta` and the full `sha-<commit>` tag. Services CI found unaffected are not
rebuilt: the current `beta` image is also tagged `sha-<commit>`, so every commit that passed main
has a complete image set and a tag can promote it.

Workflow concurrency serializes publications per ref, without canceling a
partially published run (that would leave `beta` and the registry cache half
updated). GitHub keeps at most one running and one pending run per concurrency
group; intermediate pending runs are replaced, so CI diffs against the last successful
push run instead of the previous push and no replaced commit's changes
are lost. Pushes touching only docs, plans, observability or agent files skip the
workflow (`paths-ignore`). Pin deployed images by digest (printed in the job
summary), not by tag.

## App builds and releases

Set repository variable `VITE_API_URL` to the HTTPS production URL.
It reaches both native/web builds and Turbo's frontend build cache key.
Set `DATABASE_URL` for the existing SQL/codegen build pipeline. Dependency install
uses the root `packageManager` Bun version and `--frozen-lockfile --ignore-scripts`;
the explicit build generates contracts. Docker stages use that same Bun version.
Rust compiler is pinned in `apps.yml`; update deliberately with Cargo.lock.
Workflow secrets (signing keys, store credentials, S3, Grafana, `DATABASE_URL`) live encrypted in `.github/secrets/` and are loaded by `.github/actions/sops-env` ([Secrets](secrets.md)). Third-party workflow actions are pinned to commit SHAs with version comments. The first-party
`hyoretsu/gh-actions` actions used by `ci.yml` track `@main`; pin them to a commit SHA once the
action repository's changes are pushed.

- **Beta apps** build on a main push whose CI passed and affected the frontend. By default only
  Windows, Linux and Android build, because macOS and iOS runners cost ten times a Linux one; set
  repository variable `BETA_APP_PLATFORMS` (for example `all`, or `windows,linux,macos,android`) to
  change it. They publish to one rolling prerelease named `beta`, recreated on every build, so
  there is no release noise. Versions are `X.Y.Z-beta.<run number>`, injected into the Tauri config
  overlay at build time; the file itself is untouched.
- **Stable apps** build Windows (cross-compiled on Linux), Linux, macOS, Android and iOS in
  parallel (maximum five) when `stable.yml` is dispatched, from the release commit it just tagged. `beta.yml` dispatch can build only
  desktop, Android or iOS and only uploads Actions artifacts; publishing happens exclusively through `stable.yml`
  (re-run its failed jobs to retry).
- Both channels wait for CI (beta) or for the verified main images (stable).

Each build uploads installers, metadata and optional store bundle to Actions
artifacts (14-day retention). One downstream job verifies every expected platform,
variant, version and source SHA, then uploads all public assets to a draft release
before publishing it. Assets include platform/variant prefixes, `builds.json` and
`SHA256SUMS`. Published stable versions cannot be overwritten. A failed draft
publication can be retried from the same tag; builds that fail never publish a partial release.

Native desktop signing/notarization is not configured here. Windows/macOS
installers may prompt users because they are unsigned.

## In-app desktop updates

Installed Windows, Linux (AppImage) and macOS apps update themselves through
`tauri-plugin-updater`. `DesktopUpdateBanner` (mounted in `__root.tsx`) checks on
launch and every 6 hours and offers "Update and restart"; the periodic check never
restarts on its own, so open work is not lost. Before the UI mounts, `main.tsx` awaits
`installUpdateBeforeLaunch` (`native-updater.ts`): a pending release is downloaded, installed and the
app relaunched without asking (5 s check timeout; offline or any failure just starts the app). Mobile apps and `.deb`/`.rpm` installs use their
stores or package managers instead.

One-time setup (run locally; nothing leaves the machine automatically):

1. `bunx tauri signer generate -w ~/.tauri/updater.key` creates the signing key pair.
2. Add secrets `TAURI_SIGNING_PRIVATE_KEY` (file contents) and
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, and variable `TAURI_UPDATER_PUBKEY` (the
   `.pub` contents).
3. Never lose the private key: apps signed with another key can never update and
   need a manual reinstall.

How it works: `build-native.py` adds `plugins.updater` and
`bundle.createUpdaterArtifacts` through its CI config overlay, only for desktop
platforms and only when `TAURI_UPDATER_PUBKEY` is set, so local and unsigned builds
are unchanged. `apps.yml` does not use `tauri-action`, so `prepare-release.py`
assembles the manifests itself: one `updater-<variant>.json` per variant (the
default brand uses `updater-default.json`), listing each platform's signature and
asset URL, uploaded to the release with the installers.

The channel is compiled into the app through its updater endpoints, so each app follows its own channel:

| Build  | GitHub manifest                                   | CDN manifest                         |
| ------ | ------------------------------------------------- | ------------------------------------ |
| stable | `releases/latest/download/updater-<variant>.json` | `updates/<variant>/latest.json`      |
| beta   | `releases/download/beta/updater-<variant>.json`   | `updates/<variant>/beta/latest.json` |

A stable release also replaces the beta channel's manifests, so beta installs update to the
stable build when it ships, and keep following betas afterwards (`X.Y.Z-beta.N` sorts below `X.Y.Z`
and above the previous release). Only the repository's latest stable release is served to stable
installs, so betas never update them.

**Private repositories:** installed apps cannot read GitHub releases, so the release job can mirror
payloads and manifests into the public media bucket. Set secrets `S3_ACCESS_KEY_ID` and
`S3_SECRET_ACCESS_KEY` and variables `VITE_CDN_URL`, `S3_BUCKET`, `S3_ENDPOINT` and optionally
`S3_PREFIX` (the same bucket the backend uses; the CDN serves the prefix root).
`publish-updater-cdn.py` uploads `updates/<variant>[/beta]/<version>/<payload>` and then the channel's
`latest.json` (skipping with a notice when unconfigured). Beta payloads pile up with every main build:
add a lifecycle rule expiring `updates/*/beta/` objects after a few weeks.
When `VITE_CDN_URL` is set, `build-native.py` lists the CDN manifest first and the GitHub one second;
the updater tries endpoints in order, so public repositories keep working without any bucket. The
signature protects integrity, so a public bucket is safe.

Without the CDN mirror, the repository (or the endpoint) must be reachable without authentication.
The shipped version must increase on every release: the updater only offers strictly higher versions.
The `desktop-updater` capability
(`frontend/src-tauri/capabilities/desktop-updater.json`) is desktop-only through
`platforms`, because the updater and process plugins are not compiled on mobile.

## Build cost (runner minutes)

GitHub bills Linux 1x, Windows 2x and macOS 10x. To spend the least:

- **Windows is cross-compiled on Linux** (`ubuntu-latest`) with `cargo-xwin`, LLVM/lld
  and NSIS (`--runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis`).
  Only the NSIS `-setup.exe` exists: MSI needs WiX and Windows. `cargo-xwin` and the
  downloaded Windows SDK are cached; bump `CARGO_XWIN_VERSION` deliberately.
- **macOS and iOS stay on `macos-latest`.** `xtool` only builds SwiftPM iOS apps and
  neither it nor Tauri's bundler can produce a Tauri `.app`/`.dmg` or Xcode project off
  macOS, so there is no supported Linux path. Cost is limited instead by building only
  the published bundle (`--bundles dmg`), Rust/Bun caches, tag-only macOS/iOS builds by default
  (`BETA_APP_PLATFORMS`) and frontend-only beta triggers.
- Each build only bundles what is published; `CARGO_INCREMENTAL=0` keeps caches small.
- Android also caches Gradle. CI cancels superseded PR runs (and build-only app
  dispatches; publishing runs are never cancelled), caches the Postgres/Valkey/RabbitMQ
  test images, installs dependencies while the images load, and only spawns the test
  jobs that will run (`detect` plans the matrix). Stable tags rerun nothing: images are
  retagged and only the apps are rebuilt (their embedded version must change).
- **Planning and bookkeeping jobs run on `ubuntu-slim`** (1 vCPU, 5 GB, unprivileged
  container, 15-minute limit, $0.002/min against $0.006 for `ubuntu-latest`; GitHub
  rounds each job up to a whole minute): `detect`, `plan`, `release`, `summary`,
  dashboards sync. Anything needing Docker, a privileged step or more than 15 minutes
  stays on `ubuntu-latest`. `.github/actionlint.yaml` registers the label for older
  `actionlint` releases.
- Every job has `timeout-minutes`, and the shared `.github/actions/setup-bun` action
  installs the pinned Bun, restores the package cache and optionally installs
  dependencies. Third-party actions are pinned by commit SHA.
- Docker images use a GHCR registry cache (`:buildcache`, `mode=max`) beside the GHA
  cache, so layers survive the 10 GB GitHub cache quota.

## Android signing and Play

Release builds require `ANDROID_KEYSTORE_BASE64` (base64 PKCS#12),
`ANDROID_KEYSTORE_PASSWORD` (store and key password), and `ANDROID_KEY_ALIAS`.
Without these, manual build-only runs create debug APKs; every publishing run (beta or
stable) fails preflight.
Generated Android projects are initialized after applying branding. Signing files
are temporary and removed with an `always()` step.

The pipeline sets compile/target SDK from `ANDROID_TARGET_SDK` in `apps.yml`
(currently 36) in the runner-generated Gradle file, including older tracked projects.
Runner build also pins AGP 8.9.1 with Gradle 8.11.1, compatible with API 36.
Update these together as Google Play target policy evolves.

`versionCode` is `100000000 + GITHUB_RUN_NUMBER * 100 + GITHUB_RUN_ATTEMPT`,
supplied through a Tauri config overlay. The offset exceeds the old epoch-minute
scheme. Attempts 1-99 are supported. Preserve the workflow identity/run counter;
if migrating from another numbering scheme, verify the next number exceeds Play's
last uploaded version. Codes do not depend on Git commit timestamps, and every beta and
stable build gets its own, higher one.

Google Play is part of the same pipeline instead of a separate promotion: the `play` job
runs after the GitHub release, downloads the signed AAB built **by that same run** (so no
artifact can expire before use), verifies it against the build metadata and uploads it: beta
builds to the `beta` track, stable builds to `production`. Enable it with repository variable
`GOOGLE_PLAY_ENABLED=true` and configure `PLAY_SERVICE_ACCOUNT_JSON` in GitHub environments
`google-play-beta` and `google-play-production`; add required reviewers to the production
environment so a stable tag waits for approval before reaching users. Uploads serialize across
runs. Retry failed upload jobs from the same run; never rebuild an already published version.

## iOS

Default iOS build runs on macOS with Xcode, initializes `gen/apple` if missing,
and builds an unsigned ARM64 simulator `.app`, distributed as
`ios-<variant>-simulator.tar.gz`. This is a real iOS compile, not a device IPA;
use an Apple Silicon simulator to run it. It needs no Apple Developer credentials.

For a device IPA set repository variable `IOS_SIGNING_ENABLED=true` and
`APPLE_DEVELOPMENT_TEAM`, then provide secrets `IOS_CERTIFICATE` (base64 `.p12`),
`IOS_CERTIFICATE_PASSWORD` and `IOS_MOBILE_PROVISION` (base64 App Store provisioning
profile). The profile must match the app identifier and signing team. Tauri imports
temporary signing material and exports with `app-store-connect`. The build number
uses the same monotonic scheme as Android, and signed builds keep the plain `X.Y.Z`
marketing version on every channel (App Store Connect rejects prerelease versions). IPA is
attached to the GitHub release; App Store Connect/TestFlight upload is not configured.

## Local verification

Validate workflows with `actionlint .github/workflows/*.yml`.
Planner and artifact assembly use Python's standard library and can be exercised
locally with temporary output/summary files and synthetic artifacts, without building
or publishing. Cross-platform signing, Xcode, Android SDK and real registry/store
uploads require their respective runners and configured credentials.

`stable.yml` pushes the release commit and tag to `main` itself and ends with a `bump` job: the recorded versions hold the upcoming release, so after `vX.Y.Z` is published it commits `X.Y.(Z+1)` to `main` (`[skip ci]`, no-op if `tauri.conf.json` no longer holds the released version). Pushes made with `GITHUB_TOKEN` do not start other workflows, so neither commit triggers a beta run. Branch protection must allow `github-actions[bot]` to push to `main`; the next minor/major is chosen by the `version` input of the next release.

## Kubernetes and Argo CD

Manifests live in `infra/kubernetes/` (Kustomize): `base/` holds the migrate hook, backend, worker, frontend and
Ingress (class `traefik`); `overlays/staging` (namespace `zaimu-staging`, image tag `beta`,
`staging.zaimu.me` / `staging-api.zaimu.me`) and `overlays/prod` (namespace `zaimu-prod`, tag `stable`,
`zaimu.me` / `api.zaimu.me`, 2 replicas of backend and frontend) only patch tag, hosts and replicas.
`infra/kubernetes/argocd/` has the `AppProject` and the two `Application`s (staging syncs automatically, prod manually).
Migrations are an Argo CD `PreSync` Job (`zaimu-migrate`) running `bun run migrate:deploy`, equivalent to
the compose `migrate` service. Both environments read one Secret, `zaimu-env`, with the variables of
`backend/.env.example` (`DATABASE_URL`, `BETTER_AUTH_*`, `REDIS_URL`, `RABBITMQ_URL`, ...); it is committed only encrypted
(`overlays/*/secret.enc.yaml`, a `SopsSecret` turned into the Secret by sops-secrets-operator): see [Secrets](secrets.md).

Ingress and TLS: traffic reaches the cluster through a Cloudflare Tunnel (which terminates public TLS), then the
host's Caddy (caddy-docker-proxy owns host ports 80/443), then k3s's bundled Traefik (Ingress class `traefik`), which
routes by `Host`. The overlays carry no `tls` block. Traefik is exposed as a single fixed NodePort for the whole
cluster, so projects never need to know each other's ports; each repository only declares an Ingress with its hosts.
Configure Traefik once per cluster in `/var/lib/rancher/k3s/server/manifests/traefik-config.yaml` (do not set
`disable: [traefik]` in `/etc/rancher/k3s/config.yaml`), then `sudo systemctl restart k3s`:

```yaml
apiVersion: helm.cattle.io/v1
kind: HelmChartConfig
metadata:
    name: traefik
    namespace: kube-system
spec:
    valuesContent: |-
        service:
          type: NodePort
        ports:
          web:
            nodePort: 30090
```

Caddyfile (`import cloudflare` provides the certificate; Caddy passes `Host` through unchanged):

```caddyfile
api.zaimu.me, staging-api.zaimu.me, staging.zaimu.me, zaimu.me {
    import cloudflare
    reverse_proxy host.containers.internal:30090
}
```

The tunnel's Public Hostnames point at Caddy like the other sites. Remove any old A/CNAME record with the same name
first so Cloudflare can create the tunnel CNAME.

Staging and prod must not share a database. The frontend is built once per commit, so staging web talks to
the API URL in its ConfigMap (see [API URL per environment](#api-url-per-environment)).
Production follows releases without an extra commit per release: `argocd/prod.yaml` uses `targetRevision: "*"`, so Argo CD
reads the manifests of the highest semver tag (`vX.Y.Z`), and the overlay keeps the moving `stable` image tag (`imagePullPolicy: Always`).
To release: run `stable.yml`, then sync `zaimu-prod` (the sync also restarts nothing by itself when only the image changed:
run `kubectl -n zaimu-prod rollout restart deploy` afterwards, or sync with a manifest change). Rollback is syncing an older tag
with `argocd app set zaimu-prod --revision vX.Y.Z`, but the `stable` image is not versioned: pin a digest or `X.Y.Z` in the overlay
only when an exactly reproducible rollout is required.

## Infrastructure (OpenTofu)

`infra/cloud/` holds the cloud resources as OpenTofu (`modules/webhook-edge`, `envs/beta`, `envs/stable`);
Kubernetes manifests and the Argo CD `Application`s stay in `infra/kubernetes/`. `.github/workflows/infra.yml`:

- **Pull request** touching `infra/cloud/` or `backend/src/lambda/`: `tofu fmt -check`, `validate` and `plan` (the bundle comes from `bun run export`). Nothing is applied.
- **Push to `main`**: `plan` and `apply` of `envs/beta` with the saved plan.
- **Stable**: only by `workflow_dispatch` with `stable: true`, behind the `infra-stable` environment (required reviewers). `destroy` is never run by a workflow.

State lives in a Cloudflare R2 bucket through the `s3` backend (`use_lockfile`; R2 implements the conditional writes it needs, but the lock
was never exercised against R2: test two concurrent applies before relying on it). R2 has no bucket versioning, so a corrupted
state cannot be rolled back: copy it elsewhere periodically.

### Setup

1. **By hand, once:** a Cloudflare token able to edit R2 and create API tokens (`CLOUDFLARE_API_TOKEN`), a GitHub token that
   administers the repository (environments, variables, secrets) and AWS credentials able to create IAM roles and OIDC providers.
2. **Bootstrap** (a person, locally, local state, never from the workflow because it creates the role the workflow assumes):

    ```sh
    cd infra/cloud/bootstrap
    export CLOUDFLARE_API_TOKEN=... GITHUB_TOKEN=... AWS_PROFILE=...
    tofu init
    tofu apply -var state_bucket=<bucket> -var cloudflare_account_id=<ACCOUNT_ID> \
      -var 'stable_reviewer_ids=[<your github user id>]'
    ```

    It creates the R2 bucket and a bucket-wide R2 API token (its S3 credentials are written to the GitHub secrets `R2_ACCESS_KEY_ID`
    and `R2_SECRET_ACCESS_KEY`, and to the gitignored `tmp/r2-credentials.env` so you can recover them), the GitHub OIDC provider
    and the `zaimu-infra` role (limited to `zaimu-*` SQS, Lambda, IAM, logs and alarms), the environments `infra-plan`,
    `infra-beta`, `infra-stable` (reviewers on stable) and the variables `INFRA_ROLE_ARN`, `AWS_REGION`, `R2_ENDPOINT`,
    `TOFU_STATE_BUCKET`. The bootstrap state (`terraform.tfstate`, gitignored) also holds those credentials: keep it safe, and rerun the
    apply whenever permissions change (it compares the real state with the code like any other module).

3. **GitHub secret (by hand):** `POLP_WEBHOOK_SECRET` (it lands in the state).
4. After the first workflow apply: register `<function_url>webhooks/polp` in the provider dashboard, set `WEBHOOK_QUEUE_URL` on the
   worker from `queue_url` and attach `consume_policy_arn` to the worker's identity.
