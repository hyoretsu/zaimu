# Zaimu-specific engineering rules

Read this file before implementation or review in Zaimu. These rules supplement [AGENTS.md](../AGENTS.md); product/domain rules remain in [business-rules.md](business-rules.md). Paths in backticks are relative to the repository root.

## Exact multiasset accounting and quotes

`Asset` identifies a denomination and its accounting precision. `FinancialAccountAsset` stores one `Numeric(38,18)` cache per account/asset; ledger movements and asset-specific checkpoints remain the source of truth. Native quantities cross SQL/API/guest storage as decimal strings and use shared decimal/BigInt arithmetic. SQL builder projections preserve native NUMERIC strings, including aliases and transactions; do not cast native quantities to JavaScript numbers. Numeric projection is allowed only after explicit fiat valuation.

`yieldCurrency` is nullable and derived by the server as the account's primary currency (first fiat holding; it is never client input and is kept for display/legacy reads). Yields apply to every fiat holding: the calculator runs once per (account, fiat asset) with the account-level rate/tax configuration, and `FinancialAccountYield` rows are keyed by `assetCode`. Forecast engines isolate non-yield positions before applying yields and recombine them for display. POINTS is a separate nonmonetary balance, never a priced holding.

`AssetQuoteSnapshot` stores dated prices, source timestamps, and provider identity. Mappings are explicit (`brapi:<id>` or `coinbase:<id>`); ticker resemblance never chooses a provider or establishes stablecoin parity. `BRAPI_TOKEN` configures brapi authorization. Held brapi-mapped assets refresh at startup and hourly; historical requests never substitute current prices. Guest quotes use the public dated quote endpoint and identity-scoped local cache. Coinbase catalog accounting precision must not be reduced by its display exponent, including ETH's 18-place quantities. Preserve provider IDs even when an application code needs normalization.

## Scrollbars

Every scrollable section must use the project's custom scrollbar through `ScrollArea`, including on mobile and touch devices, unless the user explicitly requests otherwise. Styling or hiding a native scrollbar with `scrollbar-themed` alone does not satisfy this rule. Keep layout and spacing on an inner content wrapper, constrain the scroll area with `min-h-0`, and enable `horizontalScrollbar` for horizontally scrollable sections.

Scrollbars must remain contained within their own scrollable div. Inset vertical and horizontal tracks and thumbs before every edge so they do not cross rounded corners or render outside the container. `ScrollArea` roots must clip overflow. On touch platforms, hide native scrollbar overlays when they cannot honor those bounds; use `ScrollArea` for a visible contained track.

## Modal scrolling

Opening or closing any modal must never change the current horizontal or vertical scroll position of the page, background lists, or parent modals, or shift their layout when locking scroll. Preserve positions through nested dialogs, autofocus, browser Back, Escape, overlay clicks, and button closes on desktop, mobile, and touch devices. Never scroll a background record into view as part of opening a modal. Apply fixes through the shared dialog and scroll-lock infrastructure so all modals follow this rule.

Keyboard scrolling (Home/End, PageUp/PageDown, Space, arrows) and Shift+wheel horizontal scrolling go through `useScrollKeys` (`frontend/src/hooks/use-scroll-keys.ts`, mounted in the root route). With a modal open, the topmost modal's scroll region receives them and the page behind never scrolls; otherwise they act on the nearest scroll container of the focused or last-clicked element. Text fields, option lists, tabs, sliders and other widgets that own these keys keep them. Never add per-component key handlers for this.

Ctrl+Enter (Cmd+Enter on macOS) submits the current form from any field, including textareas, through `useFormKeys` (`frontend/src/hooks/use-form-keys.ts`, mounted in the root route). It calls `requestSubmit`, so validation and submit handlers still run, and does nothing while every submit button is disabled. Inside a modal it falls back to the modal's form, then to the primary action of its footer (the last enabled `DialogFooter` button, or a button marked `data-submit-primary`) for modals that save through `onClick`. Never add per-form Ctrl+Enter handlers.

Every modal must use the shared `Dialog` components from `frontend/src/components/ui/Dialog.tsx`, including wrappers such as `ImportDialogContent`. Keep `DialogHeader` and `DialogFooter` visible and outside the scrollable region on desktop, mobile, and touch devices. Only the central content scrolls, through the shared `DialogBody`, which uses `ScrollArea`. Limit `DialogContent` to the visible viewport and clip its overflow; never scroll the entire modal or wrap its header/footer in a scroll area. Preserve form submission by keeping `DialogBody` and `DialogFooter` inside the same form when needed. Avoid duplicate vertical scroll containers inside `DialogBody`.

## Back navigation

Mobile system back buttons, back gestures, and browser Back must traverse every visited subpage and modal in order. Navigate to subpages through the router with history pushes, reserving replacement for redirects. Opening a modal must add a history step through the shared `Dialog`; Back closes only the topmost modal before navigating away from its page. Closing through buttons, Escape, or the overlay must consume that modal's history step without leaving dead entries. Nested modals must unwind one at a time. Preserve router history state and handle effect replay and unmounting without duplicate entries or accidental page navigation.

Never close a modal with a bare `history.back()`. A modal reached by a direct link (e.g. a shared link) has no previous app entry, so a raw back leaves the modal stuck open or exits the app/site instead of landing on the parent page; this also applies after an action, which must end on its explicit destination. Close only through the shared dialog-history helper (`frontend/src/lib/dialog-history.ts`): if the modal's own history entry exists, go back; otherwise `replace` the URL with the parent route (or the explicit post-action destination).

## Infinite scroll

Loading more items must never change the current scroll position. Keep the existing list, rows, and scroll container mounted with stable keys throughout pagination, including dependent requests and pagination errors. Never replace loaded content with a spinner, skeleton, or full-list error state when fetching another page. Show incremental loading and retry feedback after the existing items, append new items without shrinking existing content, and preserve dependent query data while pagination changes its range. Reserve full-list loading states for the initial load or an explicit filter change; never reset scroll as a side effect of pagination.

For lists that insert records before the viewport, mark stable record elements with `data-scroll-anchor`. Shared dialog history restoration in `frontend/src/lib/scroll-position.ts` preserves the first visible anchor through URL view changes; never overwrite this with a captured absolute offset after the list has compensated for inserted records.

## Button groups

Align action buttons and action groups to the right, including wrapped rows on mobile. Use `ActionGroup` for standalone actions and groups; keep modal footer actions right-aligned through `DialogFooter`.

Prefer side-by-side buttons when actions are compact, including create and edit modal footers on mobile. Use a horizontal wrapping layout and stack only when the available width cannot fit the buttons; never force stacking solely because of a small-screen breakpoint.

Buttons in the same action group must share height, border radius, icon size, and spacing. Use the same `Button` size or shared sizing classes for every action, including dialog triggers; distinguish primary actions with `variant`.

## Dynamic listing selects

Selectors with exactly one available, enabled option must select it automatically, including after asynchronous loading or changes to dependent fields. Update the form value through the normal change flow so validation and submission receive the selection. Count the complete available option set, including special options, before search filtering; typing a search must never trigger automatic selection. Preserve an existing valid selection and never select disabled options.

Every `CustomSelect` whose options come from a user-managed listing (accounts, cards, institutions, statements, categories, or equivalent) must use `searchable`. Fixed, small option sets remain non-searchable.

Special select options (such as "Sem conta específica", "Todas as categorias", or "Criar automaticamente") must always appear at the top, before options from user-managed listings. Mark them with `special: true` in `CustomSelect` options. Preserve the order of multiple special options as supplied by the caller when `sortOptions={false}`.

Searching must never hide special action options (such as adding a new record, selecting none, using defaults, or selecting all). Always keep options marked `special: true` visible at the top regardless of the search term, including when no regular option matches. Apply search filtering only to regular listing options.

## Pending actions

Pending actions block only their own conflict scope. Never disable unrelated controls from a shared mutation `isPending`. In lists, track pending record IDs; disable sibling controls only when they mutate the same record or an overlapping batch. Navigation, collapse, other rows, and unrelated actions stay enabled.

## Typography

Use only normal hyphens (`-`) in all user-facing text, generated descriptions, documentation, and tests. Replace em dashes and en dashes with normal hyphens. Example: `Fatura Inter - Set/26`.

## Toasts em modais

Modais bloqueantes exibem progresso dentro do próprio modal, sem toast de carregamento. Toasts ficam reservados a resultados finais e ações em modais não bloqueantes, fechados enquanto a operação continua. Importações de extrato e fatura mantêm o modal aberto durante o processamento para seguir à revisão.

## Shared Redis and RabbitMQ isolation

Redis and RabbitMQ instances are shared between production and development. Every Redis key (including cache epochs, locks, fences, registries, and cleanup queues) and RabbitMQ exchange/queue (including retry and DLQ) must use the environment namespace from `backend/src/shared/infra/service-namespace.ts`. API and worker must use the same `SERVICE_NAMESPACE`: `zaimu` in production and `zaimu_dev` in development. Defaults follow `NODE_ENV`; only `production` uses `zaimu`. Keep routing keys and event payload contracts unchanged. Preserve legacy production queue names to retain pending messages; development queues must always be prefixed. Never connect development consumers to production queues or share cache keys across environments.

## External service circuit breaker

External service calls may use the shared Redis-backed `DistributedCircuitBreaker` (`backend/src/shared/infra/DistributedCircuitBreaker.ts`). Name each dependency with a stable service identifier, explicitly classify successes/failures/ignored outcomes, and configure rolling window, minimum samples, failure ratio, open interval and probe lease. State is shared across workers and namespaced by `SERVICE_NAMESPACE`; Redis unavailability denies calls rather than silently bypassing the breaker. A half-open permit is single-probe and leased, with fenced completions; expiry reopens the breaker for another cooldown, but does not cancel an in-flight operation. Closed-state permit completions are idempotent within the rolling window. Breakers do not retry operations, especially mutations. Use `inspect()` and transition callbacks for diagnostics, not as a substitute for handling denied calls.

## Date selectors

Every date selector must use the project's custom components: `DateField` for single dates and `DateRangePicker` for date ranges, on desktop, mobile, and touch devices. Never use native date inputs (`date`, `datetime-local`, `month`, or `week`), `showPicker()`, or hidden native date inputs over custom triggers. Responsive behavior must preserve the custom calendar instead of switching to the browser or operating system picker.

## Input sizing and alignment

All single-line form controls must share `inputControlClassName` from `frontend/src/components/ui/input-styles.ts`: height, padding, border radius and typography. This includes text, money, time, date, select, store and tag controls. Related fields must align labels and controls through `FormFieldRow`, including wrapped labels. Keep grid children and triggers `min-w-0`, constrain controls to their column and truncate long values and placeholders. Never let intrinsic text width expand a modal. Textareas may grow vertically.

## Optional form fields

Never label form fields as "(opcional)", "(optional)", or add redundant optional-field notices. Fields without a required marker are implicitly optional. Mark required fields with `RequiredMark` instead.

## Collapsible headers

Every collapsible header must toggle from its entire row, including title, summary, whitespace and surrounding header padding. Preserve keyboard activation and accessible expanded state; keep controls inside expanded content independent.

## Collapsed listings

When a listing is collapsed, tapping or clicking anywhere on its visible card must expand it, including its title, description, summary, and padding. Use the shared listing component and preserve keyboard activation and accessible expanded state. Once expanded, keep content controls independent and collapse through the explicit toggle only.

## Required form validation

Every form must validate all required fields before saving, including custom selects and conditionally required fields. Required markers alone are not validation. Reject empty or whitespace-only values, non-finite or out-of-range numbers, and invalid field combinations. Keep the form open with an accessible, actionable validation message and preserve entered values; never start a mutation or close the modal for invalid input. Validate submitted native input values to avoid stale debounced state, and enforce equivalent rules at the persistence boundary for connected and guest modes.

## Invoice importer date synchronization

Every invoice importer must synchronize source closing and due dates through the shared finance calendar helper when applying imports, including PDF providers, bank sync and imports with no new purchases. Correct the existing cycle and preserve its ID, payments and financial links; update explicit installment calendars for that cycle. Never overwrite nominal card days from a single invoice. Keep this invariant in shared import infrastructure and cover date corrections with tests. Invoice review descriptions show only the imported filename.

## Invoice parser parity

Every change, fix or addition to an invoice parser must be checked against every other supported parser and layout in the same task. Apply equivalent behavior wherever compatible, keeping only source-format extraction specific to the bank. Cover shared behavior with regression tests across all supported readers, including both Bradesco layouts.

## Card calendar transitions

`CreditCard.calendarHistory` stores immutable calendar periods and transition snapshots.
Use shared finance cycle helpers for connected and guest books. Never identify or
correct imported invoices by month alone. Explicit correction uses statement ID;
full closing/due dates identify existing cycles. Month grouping is presentation only.

## Continuous delivery

See [CD configuration and release guide](development/cd.md) for image matrices,
the beta (main) and stable (version tag) channels, iOS signing and Google Play tracks.
Keep app publication downstream of all selected platform builds and preserve
variant isolation in the template.

## Disposable test command timeout

`scripts/test-runner.ts` limits each setup and cleanup command to 120,000 ms by default. On overloaded local machines, set `TEST_COMMAND_TIMEOUT_MS` to a larger millisecond limit while running tests or normal Git hooks. This changes only command execution time; test selection, coverage gates and disposable service isolation remain enforced.

## Formatting and linting

Bun 1.4.4+ owns formatting through the root `bunfig.toml` `[fmt]` section. Use
`bun run format` to write formatting and `bun run format:check` to check it.
`bun run lint` checks remaining Biome/ESLint rules and Biome sorting assists;
`bun run lint:fix` applies their fixes and formats last. Keep Biome formatting,
import organization and class sorting disabled, including in nested presets,
so they cannot conflict with Bun. Preserve other lint rules and validation gates.

## API request timeouts

The shared SDK transport in `frontend/src/lib/api/client-api.ts` disables request
timeouts by default, including mutations. Always pass an explicit `false` fallback
after merging request options: an undefined timeout resets Ky to its 10-second
default. Explicit per-request deadlines and cancellation remain supported. Never
automatically retry mutations after transport failures: a missing response does
not prove that the backend rolled back the operation.

## Authentication screens

`backend/src/modules/auth/otp.ts` configures one-time codes (stored hashed). Every
plugin route the product does not offer stays in `disabledOtpPaths`. Do not enable
`overrideDefaultEmailVerification`: e-mail change uses the same sender and needs a
link, because a code is never sent to an address no user owns yet.
`verification-delivery.ts` decides between code and link.

`frontend/src/routes/auth` has its own flat split-screen style, always on a black page, in `components/auth.css`
(scoped to `.zauth`, unlayered). Its taller inputs and buttons are an intentional
exception to `inputControlClassName`; do not reuse them elsewhere. Motion respects
`prefers-reduced-motion`. A password reset code stays in memory, never in the URL.

## Data sharing scope

Rule evaluation for data sharing lives only in SQL (migration `20261118T2010_data_sharing/sharing.sql`): `zaimu_shared_accounts|loans|budgets|recurrences|tags(viewer)` list visible rows (`zaimu_shared_tags` yields `(ownerId, tag, canEdit)` pairs matched by exact tag text), `zaimu_shared_access(viewer, table, row)` returns NULL (hidden), false (view) or true (edit), and `zaimu_ownership_guard` calls `zaimu_shared_write_allowed` so a write on another user's row needs an EDIT rule covering the row before and after the change. Never reimplement rule matching in TypeScript.

- Reads: resolve `requireViewContext(request)` (header `X-Zaimu-View`: `own` default, `all`, `user:<ownerId>`) and build owner predicates with `modules/sharing/application/shared-scope.ts`. Every fragment binds both the actor and the owners array; for the own view it collapses to the historical `"userId" = actor` predicate. Cache parameters go through `viewCacheParameters`. Root rows expose `ownerId` and `access` (`OWNER | EDIT | VIEW`), optional in contracts because own/guest data omits them.
- Frontend view: the chosen view (`lib/view-scope.ts`, picker `ViewScopeSelect`) is sent as `X-Zaimu-View` only on aggregating routes (`SCOPED_PATHS`: dashboard, transactions, loans, budgets, recurring, tags) and is part of their query keys (`scopedKey`). Account and card routes always request `all`, so those screens list everything; only their headline balance/limit totals follow the view (`scopeIncludesOwner`).
- Writes: resolve the owner with `requireEditableOwner` (existing rows) or `resolveCreateOwner` (new rows; root entities accept an optional `ownerId`) from `modules/auth/ownership.ts`, then run the existing logic with that owner. `zaimu.request_user` stays the actor, so the trigger is the final authority; its 42501 "Financial ownership changed" maps to HTTP 403.
- Cache fencing and realtime events also reach users returned by `shareAffectedUserIds`. Sync and guest storage stay own-only. Statement imports are stored under the card owner and an EDIT recipient may run them: `zaimu_shared_access` resolves import items (and their `CREDIT_CARD_IMPORT_ITEM` tags) through the import they belong to (migration `20261201T0135_shared_import_access`), so the trigger still authorizes every write.

## Adding a migration

A database created from nothing is built by one baseline migration (`packages/sql/migrations/app/*_native_format_baseline`) followed by its successors. `packages/sql/migrations` is the only migration graph; each `migration.json` records its `from`/`to` contract hashes and provided invariants, and `migrate` writes no references.

- New migrations: `migration plan` from the latest migration's `to` hash, authored under `packages/sql/migrations`.
- The baseline is hand-maintained source (`custom-objects.ts` adds the functions, triggers, views, CHECK constraints, trigram indexes, extensions, seed rows and marker invariants). Never regenerate it with `migration plan`, never change its `to` hash, and never change its operations after a successor exists.
- A database with an unknown marker, or tables but no marker, is refused by `scripts/migrate.ts` before any mutation.

## Prisma 8 RC compatibility

Application tooling pins `prisma` rc29 and `@prisma/orm-postgres` rc22 independently. Root overrides align the CLI's older transitive toolchain/framework with rc22: rc21 does not understand rc22 authoring type-choice descriptors. Contract generation uses the standard CLI without package source patches.

The early-RC migration history was squashed into the native baseline and its replay toolchain was removed after every database passed the historical head. Empty databases are built by the extended baseline, and the explicit migration wrapper applies later migrations from `packages/sql/migrations`. Disposable E2E covers empty-database build, repeat deployment, and unknown-marker and marker-less refusal. Full application query adoption remains in progress under plan 0039.

The native contract explicitly preserves JavaScript `Date` timestamp codecs, lowercase physical tax-table mappings and existing scalar JSON-string defaults. Do not silently turn JSON strings containing `[]` or `{}` into arrays or objects during emission upgrades.

## Development migration reload

`docker compose up -d` runs migration monitoring inside the development container
through `scripts/dev-migration-watch.sh`; no Compose Watch or host service is needed.
The `dev` service sets no `container_name`; Compose derives the name from the project, so several checkouts can run side by side.
The monitor polls migration and Prisma schema/config contents every five seconds,
waits for two stable observations, then terminates PID 1. Docker's restart policy
reruns contract emission and migration deployment before starting the application.
Migration `refs/` files are excluded because deployment writes them. Source-only
changes continue through Bun/Vite hot reload. Recreate an existing container after
changing its startup command to activate the monitor. Startup/recreation runs
migrations against the configured database and requires explicit authorization
when that database is remote/shared.

## Action batching

`shared/batch-policy.ts` explicitly registers independent list mutations. The shared SDK
transport batches those routes through `POST /batch`: 800 ms debounce (paced for consecutive human clicks), maximum wait
of three seconds, at most 50 operations and 1 MiB per envelope. Distinct actions retain
order; batches sharing a session and transport context execute sequentially. Other
mutations drain overlapping pending batches before submission; unrelated actions stay available. Forms, auth and uploads stay immediate.

The envelope has no database transaction or cache/outbox event of its own. Each internal
request reuses the authenticated session and runs normal endpoint validation, authorization,
transaction, cache fence and outbox hooks. Results remain independent; never replay
a batch automatically. Bound raw streamed bytes before parsing and forbid nested batches,
external/noncanonical paths and client-supplied operation credentials.

Import row approvals use `completionGroup` in the shared background action runner.
Keep row locks until grouped refresh finishes, aggregate final feedback, and retain
individual failure recovery. Closing a dialog must not discard its queued actions.
In the transaction import review each approval returns `approvedItemIds`: its `onResolved` drops those rows
from the cached review and lowers the pending counts at once (closing the review when `finished`), and the
group end only marks the transaction domains stale (`cacheRefresh: "stale"`). Item edits and reconciliations
return only the rows they can change (the item plus the rows sharing its old/new date or external id, whose
duplicates and transfer suggestions may move), which replace the cached rows instead of refetching the review.
Card import review actions (approve, discard, edit, reconcile) return what they left of the import
(`removedItemIds`, `pendingItemCount`, `finished`; edits also the changed rows). The dialog applies each response
to the loaded review pages and the pending list as it settles (`applyCreditCardImportReviewChange`), closes when
finished, and once the group ends only marks the `statement` domains stale (`cacheRefresh: "stale"`). One correlation id
per reviewed import keeps its approvals in one batch and makes the server's echo refetch nothing here; a failed
action re-reads the import.
Credit card invoice PDFs are parsed on the device, never uploaded: the frontend reads the text
with `pdf-parse` (PDF.js worker bundled from this origin, so it also works offline), runs the
shared layouts from `@zaimu/finance/statement-parsing` and sends only the extracted purchases
to `POST /credit-card-imports/parsed-batch`. Files are parsed in parallel through
`runConcurrently` (at most `statementParseConcurrency()` at once) and then sent in one request.
The server (`createParsedCreditCardImports`) applies them in file order inside one transaction
against a single locked copy of the card's book, which it loads and saves once: each import
reconciles against the previous ones (statement cycles, pending items), so the files are never
applied concurrently, but they no longer reload the book, the `CreditEntry` view and the import
detail per file. Every file runs under its own savepoint, so one failing file is reported without
stopping the others, and imports are returned by id only (opening one normalizes it as usual).
While the transaction runs, the server pushes each file's outcome and pending-import summary on the
caller's realtime channel (`creditCardImportFile`, keyed by the request's `x-correlation-id`); the frontend
upserts it into the pending-imports cache right away and, when the job ends, only marks the related
queries stale (`markMutationCacheStale`) instead of refetching them. A missing push or a failed request
re-reads the pending list. Pushes precede the commit by at most the rest of the batch.
`POST /credit-card-imports/parsed` (one file, full import returned) runs the same core.
Keep `settleBook` and `normalizeBookStatements` between files: they are what a save plus a reload
would have done to the book. Parsers are pure
and must not import backend or browser APIs; the server PDF path (`parse-statement-pdf.ts`) only
serves the queued `/credit-card-imports/batch` endpoint.

Some Mercado Pago PDFs embed a wrong character map, so every extractor reads shuffled glyphs while
the page renders correctly. When a Mercado Pago file has transaction rows with unreadable dates
(the regular parser may still "succeed" by keeping only the readable rows) or does not parse, the
frontend OCR-es the pages that have unreadable rows with PaddleOCR (`onnxruntime-web`; the PP-OCRv3
detector, PP-OCRv5 latin recogniser, dictionary and wasm runtime are emitted under `ocr/` by
`frontend/vite.ocr-assets.ts` from `frontend/ocr-models/`, so it stays offline and on-device;
`frontend/src/lib/statement-parsing/paddle-ocr/` rebuilds one text line per table row) and `mercado-pago-ocr-decoder.ts` uses the OCR only to learn that document's glyph map; the
decoded text keeps the extractor's exact digits. The result is accepted only when the purchases add
up to the printed statement total, otherwise the file is rejected. Statements that parse normally
never run the OCR.

PDF statement and invoice imports use dedicated multipart `/transaction-imports/batch` and
`/credit-card-imports/batch` endpoints, not the JSON action queue. Each selected file
is durably queued with its own outcome; workers bound processing concurrency and
serialize imports per destination. Each `import-file` message wakes a drain that claims, in one
transaction, the first unfinished file of every destination (of one user, any of their batches, up to
`IMPORT_FILE_DRAIN_LIMIT`, default 8) and runs them with `IMPORT_FILE_CONCURRENCY` (default 4) in
flight under a single cache fence; it repeats until nothing is claimable, so messages of files already
drained are no-ops. Upload acceptance is not completion: the frontend
polls owner-scoped job status and retries only failed files. There is no selection
count limit; ordinary multipart byte limits still apply.

Guest actions keep local persistence and never use the backend batch endpoint.

## Mobile keyboard avoidance

Shared dialogs follow the VisualViewport height and offset, keeping headers and
footers above the software keyboard. Popovers must also fit that viewport, including
searchable selectors. Keep option lists shrinkable inside ScrollArea. Focus recovery
may scroll only the input's own ScrollArea, never a background page or parent modal.

## URL view state

Persist committed data-view controls through `frontend/src/hooks/use-url-view-state.ts`:
search text, filters, date ranges, selected periods/tabs.
Use simple query parameters (`account`, `search`, `type`, `startDate`, `endDate`),
never JSON objects or wrappers. Composite controls declare explicit field mappings;
repeated selections use repeated parameters. Omit default and empty values.
Validate incoming values with schemas from `frontend/src/lib/view-state.ts` or domain schemas.
Use history replacement for every view change, preserving unrelated parameters,
hashes, router state and the current page/modal. Filters must never add history steps.
Modal opening retains its own history behavior. Modal closing follows "Back navigation" (never a bare `history.back()`). Keep draft form values, transient
popover searches, hover state, collapsed/expanded sections and automatic infinite-scroll pagination local.
Follow AGENTS.md "URL state relevance": load-more counters, previous/next expansion
counts, cursors and loaded-window size/radius must remain local, never persisted.

Explicit share links are the only exception to plain parameters: the loan comparison
"Copiar link" action writes one opaque, versioned and schema-validated `offers`
payload. Opening it imports the offers into the local draft once and removes the
parameter with history replacement; the payload never acts as live view state.

Data-view modals must restore their parent context from plain URL parameters, not
only keep the selected tab or filters. Pass a stable `url` descriptor to shared
`Dialog`, and derive its selected record/open state from URL state. Include owned
view parameters in the descriptor's `clear` list. URL-backed dialogs reconstruct
one clean background entry on direct links, adopt existing entries on reload and
restore on Forward. Closing must clear identity and dependent parameters together
when a dependent parameter can itself trigger restoration. Statement-only credit
card links resolve the owning card within the current user's cards; new links also
record `card` so reopening does not require searching other cards.

## Daily account yields

The worker schedules daily account-yield recovery at startup and in its normal timer,
independently of reference-rate downloads. Commands deduplicate by account and completed
Recife date, replay from account creation through yesterday, and serialize per account
inside a database transaction. Existing user overrides and manual/imported yields remain intact.

Historical bootstrap coverage is not a publication freshness guarantee. From 6h in
`America/Recife`, hourly commands re-fetch the latest 30 completed calendar days for
CDI/Selic/IPCA/TR, bypassing completed/no-data history units. Empty responses preserve
stored rates; newly published or corrected values trigger dependent account recalculation.
Missing rates or calendar coverage remain pending until a subsequent recovery command.

Work finished by the worker after the HTTP response (yield recalculation, statement and import jobs) reaches
open clients through `GET /realtime/stream` (SSE, cookie-authenticated, hidden from the SDK): the worker's
`CacheInvalidationConsumer` publishes each domain event on a per-user Redis channel once the server cache is
fresh, and the frontend (`lib/realtime.ts`) refetches the matching cache operations. A new asynchronous side
effect needs its aggregate mapped in `lib/realtime-operations.ts`. Events appended by the HTTP write hook carry
the request's `x-correlation-id`; a client that already applied that write's result calls `expectLocalEcho`
with the id it sent, so its own echo refetches nothing (other tabs and devices still refetch). Derived worker
events never carry it, since they may reuse a request's correlation id for changes the client did not apply.

Invitations and the notification feed are push-driven too: `accountTransfer` and `dataShare` events refresh
their lists and the feed (`accepted` transfers and `accepted`/`revoked`/`rules_changed` shares refresh every
domain), and the mapping reads `eventType` and the hook payload's `pathname` to keep notification reads,
nickname writes, debt invitations and institution/network reviews narrow. Every `AppNotification` insert sits
next to an event reaching its user, except admin review requests and institution review results for authors
without an account there, so those lists keep only a 5-minute safety-net poll (`IDLE_POLL_MS`). Writes whose
response carries the entity (transfers, shares, nicknames, loan scenarios, read notifications) patch the cache
with `setQueryData`; only accepted transfers and shares the recipient accepts or ends refresh financial data.

Bank sync runs push `bankSyncRun` events themselves (`bank-sync/application/run-events.ts`), each after the write
it reports committed and its cache entries were retired: throttled `progress` with the run's counters (unscoped runs
only) and `finished` with the full `GET /bank-sync/sync` status for the owner plus `touched` (`ledger`, `card`,
`reviews`), which debt counterparts and share recipients whose data changed also receive. The frontend writes the
status with `setQueryData`, refetches only the touched domains and marks the rest of a run's domains stale; it polls
a running run every 1.5 s only while the stream is down (20 s safety poll otherwise, re-read on reconnect). Consent
webhooks push `bankSyncConnection` after the connection is stored, so pending authorizations of providers whose
overview entry says `webhooks` also relax to the 20 s poll.

Every write that changes what the dashboard shows must retire the `dashboard` namespace of every user who reads
it, otherwise the cached entry outlives the data. Pick the mechanism by who is affected:

- Routes of a user's own data: map the route root in `aggregateForPath` (`data-consistency.ts`) and list the
  namespaces in `cacheInvalidationMatrix` (`dashboard` included). The plugin fences the caller, the debt counterparts
  and the share users before the write and invalidates them after commit. Personal calendar preferences (country,
  time zone, invoice timing) use `userPreference`, which retires every namespace.
- Global catalogs (holiday calendars, tax tables, institution rules, history collections): add the route to
  `globalCacheWrites`; a successful call appends a durable `cache`/`invalidate-all` outbox event and bumps
  `cache:epoch` after commit, so every entry of every user dies.
- Exchange and quote snapshots, and units of a currency history collection: `appendGlobalCacheInvalidation` inside
  the transaction that inserts the row. `CacheInvalidationConsumer` retires the epoch at most once per 5 s window
  with a guaranteed trailing run, so a backfill burst costs one flush per window.
- Worker jobs: wrap them in `withWorkerCacheWrite`/`withWorkerCacheFence` with `withShareRecipients(owners)` so the
  invalidation runs when the job finishes, also for the recipients of the owner's shares.
- Scripts and manual SQL outside the API: call `invalidateUserCaches(userIds)` / `invalidateAllCaches()`
  (`shared/infra/cache/global-invalidation.ts`) after the commit, or run `bun run cache:invalidate --user <id>` /
  `--all` in `backend/` with the `REDIS_URL` of the affected environment.

`dashboard-invalidation-contract.integration.test.ts` walks every mutating route registered in `server.ts` and fails
when one neither invalidates `dashboard`, retires everything, nor appears in its explicit, justified exception list.

Cache validity is 60 s (`CACHE_MAX_AGE_MS`) unless a caller opts in through the last argument of `DistributedCache.remember`/`read` (`{ maxAgeMs, freshnessFor }`). Only `GET /dashboard/` and `GET /dashboard/comparison` do: their entries stay valid until a `dashboard` invalidation or the business day changes (`dashboardCacheDay(businessNow())` is part of the key, read once and shared with the calculation), bounded by the safety deadline `CACHE_EVENT_BOUNDED_MAX_AGE_MS` (milliseconds, default 24 h, invalid values fall back to 24 h). `freshnessFor` returns to 60 s for results whose inputs move without an event (see `dashboard-cache-freshness.ts`). Any new input read by these calculations that changes without a user write must invalidate the `dashboard` namespace or be added to that check.

The Prometheus counter `cache_operations_total` carries `result` (`hit`/`miss`/`bypass`) and `namespace`. Every emission goes through `logCacheOperation` in `DistributedCache.ts`, so the label is always present; per-entity namespaces (`transactions:detail:<id>`, `imports:detail:<id>`, `credit-cards:<id>:statements`) collapse to their family through `cacheMetricNamespace`, keeping the cardinality bounded. Never add user ids or keys as labels. Dashboard hit rate: `sum(rate(cache_operations_total{namespace="dashboard",result="hit"}[5m])) / sum(rate(cache_operations_total{namespace="dashboard"}[5m]))`.
Import batches are the exception: after each file the worker publishes `importBatch` (with the `batchId` as `aggregateId`) straight to the user channel, and `waitForImportBatch` re-reads the batch on that push and after every stream reconnect, keeping only a 20 s poll as a safety net.

## Assets and quotes

`Asset` is the global catalog of fiat and crypto codes (`code`, `kind`, `decimals`, `quoteProvider`); balances live per `(financialAccountId, assetCode)` for fiat and per `(financialAccountId, assetCode, networkId)` for crypto. Asset codes are 2-12 uppercase alphanumerics.

Holdings are split by denomination: `FinancialAccountAsset` is fiat only and `CryptoAccountHolding` (composite PK `(financialAccountId, assetCode, networkId)`, no nullable key columns) is crypto only. `FinancialAccountType` includes `CRYPTO`; fiat accounts hold only `Asset.kind='FIAT'` and `CRYPTO` accounts only crypto, enforced by DB triggers (not only application code), including the deferred rule that `networkId` on `BalanceAdjustment`, `Transaction.originNetworkId`/`destinationNetworkId` and JSON fees is present if and only if the account is `CRYPTO`. `BalanceAdjustment` uniqueness is `(userId, financialAccountId, assetCode, networkId, date)` with `NULLS NOT DISTINCT`. The ledger SQL keys balances by `(accountId, assetCode, networkId)` with a null network for fiat; never merge networks of the same asset. A crypto fee carries `networkId` and debits the origin `CRYPTO` account; same-account transfers are accepted only on a `CRYPTO` account across different networks. Yields, cards, rewards, loans and open-finance reject `CRYPTO` accounts. `CryptoNetwork` (name only, `PENDING|APPROVED|REJECTED|REJECTED_PRIVATE`, versioned) follows the institution review flow (`CryptoNetworkProposal`, `CryptoNetworkReviewAudit`, `FOR UPDATE` review, outbox event, 20 pending proposals per user); a merge repoints holdings, adjustments, transactions and fees in one transaction. Reuse the institution name normalizer from `shared/domain`.

The crypto cutover is a migration pair: the first adds the `CRYPTO` enum value and the network tables with the approved network seed (an enum value cannot be used in the transaction that adds it), the second is the `rawSql` + `cutover.sql` migration in one transaction. The cutover maps each crypto asset to its native network through a fixed table (tokens without a native network, such as USDC/USDT, default to Ethereum) and aborts listing the codes when an asset has no entry. Accounts holding only crypto become `CRYPTO` in place; mixed accounts keep their fiat and move all crypto holdings, adjustments, transaction sides and links to one nameless `CRYPTO` account per user and institution, so a transaction left with sides in different accounts becomes a transfer between them. It then fills `networkId`, creates the new constraints and triggers, drops the old ones, recreates dependent views without CASCADE and adds `CRYPTO` to the institutions' account types. It aborts with a report, never guessing, when a crypto fee's origin is not a `CRYPTO` account after the split, and post-checks that no fiat account holds crypto and no crypto row lacks a network. Never run it against a remote database. Crypto amounts use `Numeric(38,18)` and travel as decimal strings; never convert them through `number`. Format every monetary value through the single asset formatter in `packages/finance`, never ad hoc `Intl.NumberFormat`. Quotes come from brapi.dev (`BRAPI_TOKEN`, `Authorization: Bearer`) and follow the `CurrencyRateSnapshot` rule: no silent substitution by the current quote.

## Heavy computation workers

`GET /dashboard/comparison` computes in a worker thread via `offload` (`backend/src/shared/infra/compute/offload.ts`), bounded by `HEAVY_COMPUTE_MAX_CONCURRENT`, `HEAVY_COMPUTE_QUEUE_MS` and `HEAVY_COMPUTE_TIMEOUT_MS`. The API boots a pre-loaded standby worker (`StandbyWorkerPool`, `standby-worker.ts`; started in `api.ts` after the port opens) so the first job does not pay the ~1.7 s module import: `COMPARISON_WORKER_STANDBY=false` disables it, `COMPARISON_WORKER_STANDBY_SIZE` (default 1) sets the pool size, and the cost is the idle worker's RSS (~140 MB per slot). A slot runs one job at a time; a job that finds no idle slot, a dead worker or a disabled pool runs in a disposable worker exactly as before, so a request never fails because of the standby. A job past its deadline, a crash or an unexpected exit terminates the worker and recreates it with exponential backoff; the business clock is installed per job and restored in `finally`, and no handler may keep user data in module state. The standby flushes telemetry only on shutdown (`stopStandbyWorkers` in `main.ts` on SIGTERM/SIGINT); each job carries the request's `traceparent`.

## OpenTelemetry

API and worker initialize the opt-in SDK before importing application modules. Development preload and release build share the backend AST transform; React functions remain outside that transform. SQL instrumentation belongs at the physical pg execution boundary, preserving existing performance counters. Do not export SQL parameters, raw results, credentials, private documents or business values. Keep metric labels limited to technical, finite attributes.

Web and Tauri export only the restricted trace subset through the application's `/telemetry/traces` gateway. Keep Collector URLs and credentials private. Optional outbox context requires the reviewed additive nullable column before enabling its flag; no normal application startup applies this migration. See [observability configuration and operations](observability.md) for setup, capture limits, sampling, retention, dashboards and new module instrumentation.

## Tags

A tag is text, never a row of its own. `TagAssignment(userId, tag, entityType, entityId)` links it to a transaction, credit purchase, recurrence or import item; `userId` is the owner of the tagged entity (also when a shared editor writes it), and the unique index `(userId, tag, entityType, entityId)` plus `(entityType, entityId)` serve lookups, filters and suggestions. Budgets (`MonthlyBudget.tag`) and sharing rules (`DataShareRule.tag`) store the same text. API writes send `tags: string[]` (`TagList` in `backend/src/modules/tags/infra/elysia/TagsDTO.ts`, normalised by `normalizeTags`) and reads return `tags: string[]`; `GET /tags` lists the distinct visible texts and is never cached because every tagged write changes it. Never add colour, icon, hierarchy or a tag catalogue table back: identity is the text, so the same word from different owners is one suggestion.

## AI assistance

The backend depends on the `LlmProvider` port (`backend/src/modules/ai/domain/llm-provider.ts`: `generateObject` with a TypeBox schema, `runTools` with read-only tools); adapters live in `ai/infra` and `AI_PROVIDER` picks one. `AiGateway` is the only code allowed to call a provider: it requires user consent and an available provider, enforces the daily quota, applies `redact` (masks tax IDs, e-mail, phone, account/card numbers, Pix keys), calls the provider with timeout and `AbortSignal`, revalidates the output against the TypeBox schema and records `AiUsage`. `AiUsage` stores task, provider, model, token counts, latency and status, never input or output content; logs and spans follow the same rule. Models come from `AI_MODEL_FAST`/`AI_MODEL_SMART`; without them the feature is unavailable, so never hardcode model names. AI routes never write financial entities. Tests use `FakeProvider` and never call a real provider. The frontend marks suggestions with `AiSuggestionBadge` (`src/components/ui`) and reads settings through `useAiSettings` until the generated SDK exposes them. See [AI assistance guide](development/ai.md).
