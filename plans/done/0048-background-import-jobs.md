# Background import jobs

Status: code-complete. Pending developer validation: screenshot check of the dialogs and toasts, and a manual run of an import with the dialog closed and the app reloaded.

## Problem

Statement imports are tied to their dialog. The dialog cannot be closed while an import runs, a failure leaves the user inside the dialog, and nothing survives closing or reloading the app.

- **Credit card statements** are parsed on the device (PDF.js/OCR) and uploaded one file at a time (`importParsedCreditCardStatements`). Everything runs in page JS.
- **Transaction statements** are uploaded once and queued on the server (`resumeImportBatch` + `waitForImportBatch`). The `batchId` lives in `sessionStorage`.

## Scope (phase 1)

A global import job manager outside the dialogs. Phase 2 (Android foreground service, server-side parsing) is out of scope: parsing still only continues while the app process is alive.

1. **Job store** (`lib/import-jobs/import-job-store.ts`, zustand, in memory): jobs with kind, label, status (`queued | running | completed`), progress, per-file failures and imported count.
2. **Runner** (`lib/import-jobs/start-import-job.ts`):
    - `startImportJob` runs the work independently of any component. Jobs of the same kind and card/account run one after another, since each import reconciles against the previous one; other scopes run in parallel.
    - It refuses a job whose dedupe key is already queued or running.
    - A loading toast shows progress. Completion shows a success toast (with "Revisar" for a single imported file) or an error toast with "Ver erros".
    - Cache refresh goes through `captureCacheMutation` + `invalidateMutationCache`, so it works after the dialog has unmounted.
3. **Errors dialog** (`components/import-jobs/ImportJobErrorsDialog.tsx`), opened by the toast action, lists each failed file with its reason.
4. **Host** (`components/import-jobs/ImportJobsHost.tsx`, mounted in `main.tsx`):
    - Renders the errors dialog.
    - Warns on `beforeunload` while a job needs the page.
    - Holds a screen wake lock while a device-side job runs (mobile).
    - Resumes persisted server batches on start.
5. **Persistence for server batches**: `transactionImports.createBatch` reports the accepted `batchId` (`onAccepted`). The manager stores `{ batchId, label, fileNames, identity }` in `localStorage` and removes it on completion. On start, records for the current identity are resumed through `transactionImports.waitForBatch`. Device-side jobs are not persisted: their files cannot be restored.
6. **Dialogs** validate, call `startImportJob`, and close immediately. Progress, per-file errors and the "wait for the jobs" text leave the dialogs.

## Not done

- Phase 2 (keep parsing alive when the app is backgrounded).
- Retrying failed files from the errors dialog (files are re-picked by the user).
- Other long operations have no progress callbacks today, so nothing else is migrated. The manager is generic (`kind` + `run`) for when they appear.

## Validation

- Frontend browser fixture is not added: the change is state/toast logic; screenshot validation of the dialog and toast covered manually.
- Pre-commit hook runs type-check and build.
