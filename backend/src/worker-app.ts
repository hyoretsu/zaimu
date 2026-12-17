import { markOperationFailed, operation } from "@zaimu/observability";
import { shutdown as shutdownTelemetry } from "@zaimu/observability/sdk";
import { handleBankSyncSignal } from "./modules/bank-sync/application/signals";
import { handleBankSyncSync, recoverBankSyncRuns } from "./modules/bank-sync/application/sync";
import { refreshHeldAssetQuotes } from "./modules/financial-history/application/asset-quote-refresh";
import { handleCurrencyHistoryCommand } from "./modules/financial-history/application/currency-history-jobs";
import { recoverHistoryCollections } from "./modules/financial-history/application/history-collections";
import { deliverNotifications } from "./modules/notifications/notification-deliveries";
import { enqueueDailyAccountYieldRecalculations } from "./modules/reference-rates/application/daily-account-yield-jobs";
import {
	enqueueDailyReferenceRateFetches,
	ensureReferenceRateBootstrapJobs,
	handleAccountYieldRecalculationCommand,
	handleReferenceRateFetchCommand,
} from "./modules/reference-rates/application/reference-rate-jobs";
import { handleImportFile, recoverImportFiles } from "./modules/transaction-imports/application/jobs";
import { webhookHandlers } from "./modules/webhooks/infra/handlers";
import { sqsWebhookQueue, WebhookQueueConsumer } from "./modules/webhooks/infra/WebhookQueueConsumer";
import { publishScheduleMaterialization } from "./shared/application/schedule-materialization-command";
import { handleScopedScheduleMaterialization } from "./shared/application/scoped-schedule-materialization";
import { RabbitMqBroker } from "./shared/infra/broker";
import { CacheInvalidationConsumer, DistributedCache, RedisCache } from "./shared/infra/cache";
import {
	runAccountYieldRecalculation,
	runReferenceRateWrite,
} from "./shared/infra/cache/worker-cache-commands";
import { OutboxPublisher } from "./shared/infra/outbox";

const broker = new RabbitMqBroker();
const publisher = new OutboxPublisher(broker);
const cacheInvalidation = new CacheInvalidationConsumer(new DistributedCache(new RedisCache()));
const webhookQueue = process.env.WEBHOOK_QUEUE_URL
	? new WebhookQueueConsumer(sqsWebhookQueue(process.env.WEBHOOK_QUEUE_URL), webhookHandlers)
	: null;
const scheduleIntervalMs = Number(process.env.SCHEDULE_MATERIALIZATION_INTERVAL_MS ?? 60_000);
let scheduleTimer: ReturnType<typeof setInterval> | undefined;

const shutdown = async () => {
	publisher.stop();
	webhookQueue?.stop();
	await cacheInvalidation.flush().catch(() => {});
	if (scheduleTimer) clearInterval(scheduleTimer);
	await broker.close();
	await shutdownTelemetry();
	process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await broker.start();
await broker.consume("cache-invalidation", event => cacheInvalidation.handle(event));
await broker.consume("bank-sync-sync", handleBankSyncSync);
await broker.consume("bank-sync-signal", handleBankSyncSignal);
await broker.consume("import-file", () => handleImportFile());
await broker.consume("currency-rate-history-fetch", handleCurrencyHistoryCommand);
await broker.consume("schedule-materialization", handleScopedScheduleMaterialization);
await broker.consume("reference-rate-fetch", event =>
	runReferenceRateWrite(event, () => handleReferenceRateFetchCommand(event)),
);
await broker.consume("account-yield-recalculation", event =>
	runAccountYieldRecalculation(event, () => handleAccountYieldRecalculationCommand(event)),
);
await publishScheduleMaterialization(broker);
await ensureReferenceRateBootstrapJobs();
await enqueueDailyReferenceRateFetches();
await enqueueDailyAccountYieldRecalculations();
await deliverNotifications();
await recoverBankSyncRuns();
await recoverImportFiles();
await recoverHistoryCollections();
void refreshHeldAssetQuotes().catch(() => console.warn("Held asset quote refresh unavailable"));
scheduleTimer = setInterval(
	/* @otel-ignore */ () => {
		void operation("schedule.tick", async () => {
			await Promise.all([
				deliverNotifications(),
				publishScheduleMaterialization(broker),
				recoverBankSyncRuns(),
				recoverImportFiles(),
				recoverHistoryCollections(),
				refreshHeldAssetQuotes(),
				ensureReferenceRateBootstrapJobs(),
				enqueueDailyReferenceRateFetches(),
				enqueueDailyAccountYieldRecalculations(),
			]).catch(error => {
				markOperationFailed();
				console.error("Failed to publish scheduled commands", error);
			});
		});
	},
	scheduleIntervalMs,
);
void webhookQueue?.run();
console.log("Zaimu worker running");
await publisher.run();
