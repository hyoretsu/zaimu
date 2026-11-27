# Continuous delivery

`.github/workflows/cd.yml` publishes GHCR images on pushes to the deployment
branches. `.github/workflows/apps.yml` builds apps on version tags (`v1.2.3`)
or manual dispatch. Both use `.github/scripts/plan-cd.py` to emit explicit matrices.
Library packages never become container targets. No workflow deploys containers
to a server or runs database migrations; production migrations run on the server
through the `migrate` service in `compose.production.yaml` (see
[Migrations on deploy](#migrations-on-deploy)).

## Migrations on deploy

`compose.production.yaml` defines a one-shot `migrate` service that uses the
backend image and runs `bun run migrate:deploy` from `packages/sql`. The `backend`
and `worker` services depend on it with `service_completed_successfully`, so they
start only after migrations succeed; a failed migration aborts `docker compose up`
and keeps the previous containers running. The command is whatever the SQL
package's `migrate:deploy` script does, so the compose file does not depend on a
specific migration tool. `BACKEND_IMAGE` overrides the backend image and defaults
to the repository's `latest` image; pin it by digest for real deploys. Deploy with
`docker compose -f compose.production.yaml pull && docker compose -f compose.production.yaml up -d`.

Migrations run before the new backend starts, so the previous version briefly serves
traffic against the new schema: keep migrations backward compatible (expand, then
contract in a later release).

## Images

Backend changes select API and worker; frontend changes select the web image.
Turbo detects transitive dependents. Manual dispatch selects `all`, `backend`,
`worker` or `frontend`. Builds run in parallel (maximum six), with separate layer
caches per service/variant. All images receive a full `sha-<commit>` tag;
only the repository default branch receives `latest`.

Workflow concurrency serializes publications per branch, without canceling a
partially published run (that would leave `latest` and the registry cache half
updated). GitHub keeps at most one running and one pending run per concurrency
group; intermediate pending runs are replaced, so `detect` diffs against the last
successful push run instead of the previous push and no replaced commit's changes
are lost. Pushes touching only docs, plans, observability or agent files skip the
workflow (`paths-ignore`). Pin deployed images by digest (printed in the job
summary), not `latest`.

## App builds and releases

Set repository variables `VITE_API_URL` and `VITE_APP_URL` to HTTPS production
URLs. They reach both native/web builds and Turbo's frontend build cache key.
Set `DATABASE_URL` for the existing SQL/codegen build pipeline. Dependency install
uses the root `packageManager` Bun version and `--frozen-lockfile --ignore-scripts`;
the explicit build generates contracts. Docker stages use that same Bun version.
Rust compiler is pinned in `apps.yml`; update deliberately with Cargo.lock.
Third-party workflow actions are pinned to commit SHAs with version comments.

A push of `v<tauri version>` builds Windows (cross-compiled on Linux), Linux, macOS, Android and iOS in
parallel (maximum five). Update the native Tauri version before creating the tag.
Manual dispatch can build only desktop, Android or iOS without publishing.
Publishing requires `platform=all`, `publish=true`, and selecting the matching
existing version tag as the workflow ref. Google Play promotion is a separate manual workflow.
A manual build on a branch only uploads Actions artifacts.

Each build uploads installers, metadata and optional store bundle to Actions
artifacts (14-day retention). One downstream job verifies every expected platform,
variant, version and source SHA, then uploads all public assets to a draft release
before publishing it. Assets include platform/variant prefixes, `builds.json` and
`SHA256SUMS`. AABs stay in Actions artifacts for the store job. Published versions
cannot be overwritten. A failed draft publication can be retried from the same
tag; builds that fail never publish a partial release.

Native desktop signing/notarization is not configured here. Windows/macOS
installers may prompt users because they are unsigned.

## In-app desktop updates

Installed Windows, Linux (AppImage) and macOS apps update themselves through
`tauri-plugin-updater`. `DesktopUpdateBanner` (mounted in `__root.tsx`) checks on
launch and every 6 hours and offers "Update and restart"; it never restarts on its
own, so open work is not lost. Mobile apps and `.deb`/`.rpm` installs use their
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
asset URL, uploaded to the version release with the installers. Installed apps poll
`https://github.com/<owner>/<repo>/releases/latest/download/updater-<variant>.json`.
All variants share one tag, so no rolling release is required; a per-variant file
name keeps different brands apart. Only the repository's latest release is
served, so prereleases (`v1.2.3-rc.1`) never update installed apps.

**Private repositories:** installed apps cannot read GitHub releases, so the release job can mirror
payloads and manifests into the public media bucket. Set secrets `S3_ACCESS_KEY_ID` and
`S3_SECRET_ACCESS_KEY` and variables `VITE_CDN_URL`, `S3_BUCKET`, `S3_ENDPOINT` and optionally
`S3_PREFIX` (the same bucket the backend uses; the CDN serves the prefix root).
`publish-updater-cdn.py` uploads `updates/<variant>/<version>/<payload>` and then
`updates/<variant>/latest.json` (stable releases only; it skips with a notice when unconfigured).
When `VITE_CDN_URL` is set, `build-native.py` lists the CDN manifest first and the GitHub one second;
the updater tries endpoints in order, so public repositories keep working without any bucket. The
signature protects integrity, so a public bucket is safe.

Without the CDN mirror, the repository (or the endpoint) must be reachable without authentication.
The version in `frontend/src-tauri/tauri.conf.json` must increase on every release:
the updater only offers strictly higher versions. The `desktop-updater` capability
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
  the published bundle (`--bundles dmg`), Rust/Bun caches and tag-only triggers.
- Each build only bundles what is published; `CARGO_INCREMENTAL=0` keeps caches small.
- Android also caches Gradle. CI cancels superseded PR runs (and build-only app
  dispatches; publishing runs are never cancelled), caches the Postgres/Valkey/RabbitMQ
  test images, installs dependencies while the images load, and only spawns the test
  jobs that will run (`detect` plans the matrix).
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
Without these, manual build-only runs create debug APKs; releases fail preflight.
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
last uploaded version. Codes do not depend on Git commit timestamps.

To upload, run **CD - Google Play promotion** (`play.yml`), providing the published
release tag, its successful **CD - apps** run ID and an explicit track (`internal`,
`alpha`, `beta` or `production`). Configure `PLAY_SERVICE_ACCOUNT_JSON` in GitHub
environment `google-play-<track>` and add required reviewers for production.
The job downloads the original AAB, verifies its bytes against `builds.json` from
the public release and uses the built package identifier. No rebuild occurs.
Uploads serialize across version tags, while variant uploads run in parallel.
Artifacts expire after 14 days; promote before expiry. Retry failed promotion jobs
with the same source run; do not rebuild an already published app version.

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
uses the same monotonic scheme as Android. IPA is attached to the GitHub release;
App Store Connect upload is not configured.

## Local verification

Validate workflows with `actionlint .github/workflows/cd.yml .github/workflows/apps.yml .github/workflows/play.yml`.
Planner and artifact assembly use Python's standard library and can be exercised
locally with temporary output/summary files and synthetic artifacts, without building
or publishing. Cross-platform signing, Xcode, Android SDK and real registry/store
uploads require their respective runners and configured credentials.
