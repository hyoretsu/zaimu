# OpenTelemetry

Backend telemetry is enabled automatically when `OTEL_EXPORTER_OTLP_ENDPOINT` is set for API and worker; leave it unset to disable. Web/Tauri builds enable it by default in production; set `VITE_OTEL_ENABLED=false` (or `true` in development) before building to override. The SDK starts before application modules. Bun preload and build use the same AST transform; React functions are excluded.

## Local stack

```sh
export GRAFANA_ADMIN_PASSWORD='choose-a-local-password'
# Public configuration only: non-root containers must read these bind mounts.
chmod 644 observability/*.yaml observability/grafana/dashboards/*.json \
  observability/grafana/provisioning/*/*.yaml
docker compose -f observability/compose.yaml up -d --build
```

Grafana binds localhost:3300 and the Collector localhost:4318. Override host ports with `GRAFANA_HOST_PORT` and `OTEL_HOST_PORT`. Storage services use an internal network. Applications in Docker must join that network and use `http://collector:4318`. No existing application Compose or shared database is changed. Pinned upstream images gain a static Go HTTP health probe. Persistent volumes retain data across restarts.

## Configuration

| Variable                    | Default            | Purpose                                                   |
| --------------------------- | ------------------ | --------------------------------------------------------- |
| OTEL_EXPORTER_OTLP_ENDPOINT | unset (disabled)   | Private Collector URL; setting it enables the backend SDK |
| OTEL_CLIENT_VERSIONS        | NODE_ENV           | Up to ten allowed client releases; others become unknown  |
| OTEL_LOG_LEVEL              | info               | Minimum severity                                          |
| OTEL_CAPTURE_SUMMARIES      | false              | Bounded structural summaries                              |
| OTEL_FUNCTION_MAX_DEPTH     | 32                 | Nested operation limit, maximum 32                        |
| OTEL_FUNCTION_MAX_SPANS     | 1000               | Span budget, maximum 1000                                 |
| VITE_OTEL_ENABLED           | true in production | Web/native webview SDK override                           |
| TRACE_RETENTION             | 168h               | Tempo retention                                           |
| LOG_RETENTION               | 336h               | Loki retention                                            |
| METRICS_RETENTION           | 30d                | Prometheus retention                                      |

Vite values are public. No Collector credential belongs in a bundle. Clients export a restricted JSON trace subset to `/telemetry/traces`: allowed origins, 64 KiB, 64 spans, 30 batches/minute per direct peer, bounded bucket map and read timeout. Proxy trust requires operator review before relying on individual peer limits. Arbitrary URLs, errors, attributes, logs and event bodies are discarded. Client metrics are recorded before trace sampling. Authentication and SDK requests resolve the instrumented fetch transport. Tauri uses its actual webview fetch and a separate service identity.

Service names are derived in code, not configured: `zaimu-api` and `zaimu-worker` from `initialize(service, "zaimu")` in the entrypoints (exported as `OTEL_SERVICE_NAME`), and `zaimu-web` or `zaimu-tauri` from the browser SDK, which the gateway validates before forwarding. `service.namespace` is `zaimu`. `service.version` and `deployment.environment.name` come from `NODE_ENV` (backend) and the Vite mode (clients); there is no separate release variable.

## Capture and lifecycle

With `OTEL_TRACE_URL` set, every instrumented response carries one extra header, `x-trace-url`, with the Grafana link of that request's trace, so a request in the browser Network tab opens straight in Grafana. The value is a Grafana base URL (the link opens the Tempo datasource, uid `tempo`, in Explore with an absolute time range around the request) or a template containing `{traceId}`. Without the variable, with an invalid (non-http) value or for an unrecorded trace, no header is added. The link only resolves while Tempo still holds the trace: the Collector keeps every development/test trace but, in production, errors, slow requests and 10% of the rest. The header is visible in DevTools; reading it from page JavaScript additionally needs it in `Access-Control-Expose-Headers`.

While telemetry is exporting, `console.*` records go to the Collector and are not echoed locally; only errors are still written to the console. Without a Collector endpoint (outside production) structured records are printed as one readable line, e.g. `01:15:15.177 INFO  zaimu-worker worker_job queue=cache-invalidation outcome=ok durationMs=95.5`.

No SQL parameters, raw results, Redis keys, user IDs, credentials, financial amounts, documents or file content are exported. Summaries retain approved technical fields only; other values become types, counts and structure. Unknown object fields remain opaque; only fixed technical property descriptors are inspected. Arrays retain counts and at most twenty slots. Limits: depth 4, 20 collection items, 512 characters and 8 KiB. Getters, toJSON, streams and iterators are not consumed. Exception text and stacks are omitted rather than exporting potentially sensitive content.

The transformer covers own backend functions/methods and excludes generated files, dependencies, tests, administrative scripts and telemetry internals. Use `/* @otel-ignore */` directly before a function for an exclusion. Pure helpers (no calls, awaits, yields or loops), synchronous `map`/`filter`/`reduce`-style callbacks and request plumbing under `src/shared/infra/elysia` and `src/shared/infra/performance` are never wrapped, since a span there carries no useful timing. Classes keep constructors intact. Sync functions returning promises retain identity and unhandled-rejection behavior; their function spans end on synchronous return. Async function spans observe the body settlement. Generators use passive lifecycle spans from first iteration to exhaustion, return or exception; context is never held active across yields. Unclosed iterators cannot produce completed spans. Source maps compose transform and bundle mappings.

Server spans are named `METHOD /route` (`GET unmatched` when no route matched) and browser fetch spans `METHOD /path/:id` with identifiers collapsed, so a client request and the backend request it triggers share a trace and read as the same call. HTTP spans cover response-stream consumption, cancellation, disconnects and errors. W3C trace context crosses HTTP and optional outbox metadata. Delayed publication and consumption use new traces with links; request spans do not await jobs. Existing performance counters remain their single source and are not incremented by the OTEL layer.

Queues are bounded to 2048 records, export requests have a 3-second timeout and export deadlines 4 seconds. Shutdown flush is bounded to 5 seconds. Collector outages may drop telemetry but must not fail business requests. Runtime memory, CPU and event-loop metrics are included; GC is reported only where the runtime supports its PerformanceObserver entry type. Continuous profiling is excluded.

## Optional outbox column

`packages/sql/migrations/app/20261114T2247_otel_outbox_context` prepares the additive nullable JSONB column in the native migration graph, with its generated contract snapshot. The outbox always writes `telemetryContext`, so apply the migration through the normal migration workflow before deploying this code; do not apply separate DDL outside the graph. Payloads, routing keys and old events remain valid. No shared migration has been executed by this task.

## Production sampling and cost

SDKs export all spans. Collector retains development/test traces, errors, operations above two seconds and 10% of the rest. Metrics and logs have separate unsampled pipelines. Tail sampling buffers up to 10,000 traces for 30 seconds; it consumes memory and export bandwidth before discarding traces. Memory limiter: 512 MiB plus 128 MiB spike; container: 768 MiB. Queues/refusal/export failures are visible in pipeline metrics. Review long-running traces beyond the decision window and capacity before production enablement.

The `zaimu - Performance` dashboard answers "what is slow": slowest routes by mean latency and by total time, p95/mean/throughput/errors per route, slowest functions, cache, pool, event loop, workers and outbox backlog, web vitals, and trace tables for the slowest client navigations (screens) and API requests. Streaming and health routes (`/realtime/.*|/health` by default) and worker/scheduler code are excluded from the rankings through the `Ignore routes` and `Ignore functions` variables, since their duration is the connection or tick lifetime rather than latency; generic `db.*`, `http.*` and `messaging.*` spans are not ranked either, and a separate table lists slow database spans with links to their traces. Screens are not a metric label (unbounded cardinality), so they come from `client.navigation` traces. Prometheus labels are underscored: filter by `exported_job="zaimu/zaimu-api"` (not `service.name`), `http_route`, `deployment_environment_name`.

Six other dashboards provide environment/release comparison, requests/functions, dependencies, workers, clients and runtime/pipeline metrics. Prometheus evaluates alerts locally; no external contacts are configured. Log/trace links and metric exemplars are provisioned. Administrative PostgreSQL/Redis/RabbitMQ exporters remain optional and require separately supplied read-only endpoints; application instrumentation works independently.

## Validation

Work is still in progress. On November 5 the shared SDK and service commits passed normal hooks. A real SDK trace, correlated Loki record and application Prometheus counter were queried successfully in the isolated local stack. All five services became healthy; the Collector internal metrics endpoint was explicitly bound on its internal network. Earlier fixtures and synthetic stack checks remain historical evidence for the previous checkout. Current integration/E2E, image builds, dashboard queries, sampling and representative application overhead require fresh local verification. No deployment, push or shared database operation is authorized by these checks.

## Adding modules and dependencies

Own TypeScript functions under `backend/src` are transformed automatically in development and release builds. Keep administrative scripts, generated files and telemetry infrastructure in the excluded paths. Use `@otel-ignore` for lifecycle loops that never represent a completed operation. React components are not transformed. Restart a development process after changing SDK configuration.

Wrap a new dependency at its physical execution boundary with `startDependency`; finish exactly once on success or failure, including callback APIs. Do not add a second SQL counting layer around repositories. New operation names and metric attributes must come from a finite application-defined set; keep record IDs, paths, query parameters and user data out of metric labels. For durable work, capture W3C context in optional event metadata inside the transaction, then use `linkedOperation` after publication/consumption. Never retain an HTTP span until a delayed job completes.

Production operators configure allowed web origins and public API URL, pin backend/client release identifiers, apply the reviewed additive outbox migration before deploying. Route only the restricted application gateway publicly; keep Collector credentials and storage ports private. Attach containerized API/worker services to the Compose project's `telemetry` network and set the internal Collector address. Back up persistent volumes before changing retention. Collector refusal, queue saturation and failed export counters require capacity review before enabling detailed capture at production volume.

The disabled/enabled comparison measures the instrumentation switch in the same build. SDK imports and transformed call sites can still contribute startup/bundle cost with the switch disabled; this is not an unmodified-application baseline. Benchmark under comparable host load and record cold startup separately from steady request latency, CPU and RSS.

## Metric exemplars

The pinned Collector spanmetrics connector derives bounded HTTP diagnostic histograms before tail sampling, with exemplars linking measurements to Tempo. These `otel_request_*` diagnostics remain separate from canonical unsampled `http_server_*` application metrics. A retained error, slow or development trace resolves its exemplar; ordinary traces can be discarded by tail sampling. The connector is experimental in this pinned Collector release. Its cardinality limit is 2,000, resource cache 128, and metric expiration five minutes; include its CPU and memory in capacity planning.

The dashboard comparison compute worker initializes its SDK before application imports and carries only traceparent through its internal transport. Results return before export finishes. Each disposable worker retains its concurrency slot for at most one second during telemetry shutdown; exporter outages can temporarily exhaust the configured compute slots. The bounded grace can drop unsent telemetry.

Backend builds retain the runtime NODE_ENV lookup so deployment environment resources and log fields do not inherit the build host environment. Docker contexts exclude environment files; provide database configuration through the documented build secret.

### Diagnostic overhead measurement

A paired local run (`accounts`, `categories`, `creditCards`; `--diagnostic`: five samples, load 1, 10,000 transactions, same release bundle, API restarted between modes, host load average about 9) measured p95 in ms, telemetry off versus on with a local Collector:

| Scenario    | Redis cold | Hot     | 304     |
| ----------- | ---------- | ------- | ------- |
| accounts    | 564 / 395  | 6 / 21  | 6 / 25  |
| categories  | 39 / 104   | 10 / 30 | 9 / 27  |
| creditCards | 590 / 632  | 19 / 34 | 22 / 18 |

With five samples on a loaded host these figures only bound the overhead (roughly tens of milliseconds on cached reads, within noise on cold reads); they are not acceptance results.

## Syncing dashboards to a remote Grafana

`.github/workflows/grafana-dashboards.yml` pushes every `observability/grafana/dashboards/*.json` to the Grafana HTTP API when they change on `main` (or on manual dispatch). It is optional: without `GRAFANA_URL` (repository variable, or secret) the job is skipped with a notice, and without `GRAFANA_TOKEN` it is skipped with a warning. Configure `GRAFANA_TOKEN` (secret, service account token with dashboard write permission) and optionally `GRAFANA_FOLDER_UID` (variable). Dashboards keep their `uid`, so each run overwrites in place; edits made in the Grafana UI are replaced on the next sync. The remote datasources must use the uids `prometheus`, `tempo` and `loki`. A configured sync that the API rejects fails the job.
