import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";

/** Collects the accounts a sync touched so each one is replayed once, from its earliest changed date. */
export class YieldRecalculations {
	private readonly earliest = new Map<string, Date>();

	add(accountId: string, fromDate: Date) {
		const current = this.earliest.get(accountId);
		if (!current || fromDate < current) this.earliest.set(accountId, fromDate);
	}

	async flush(cause: string) {
		for (const [accountId, fromDate] of [...this.earliest]) {
			await enqueueAccountYieldRecalculation(accountId, fromDate, cause);
			this.earliest.delete(accountId);
		}
	}
}
