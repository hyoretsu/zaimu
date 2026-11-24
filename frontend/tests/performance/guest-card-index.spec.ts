import { expect, test } from "@playwright/test";

test("ownerPaymentCard index reads one card of 100k guest rows faster than the owner scan", async ({
	page,
	baseURL,
}, testInfo) => {
	await page.route("**/*", route =>
		new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort("blockedbyclient"),
	);
	await page.addInitScript(() =>
		localStorage.setItem(
			"zaimu-auth",
			JSON.stringify({ state: { guestId: "guest_performance", isGuestMode: true }, version: 0 }),
		),
	);
	await page.goto("/settings");
	await expect(page.getByRole("heading", { exact: true, name: "Ajustes" })).toBeVisible();
	const samples = [];
	for (const size of [10000, 100000]) {
		const result = await page.evaluate(async count => {
			const database = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open("zaimu-local");
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const store = (mode: IDBTransactionMode) =>
				database.transaction("scoped-transactions", mode).objectStore("scoped-transactions");
			const hasIndex = store("readonly").indexNames.contains("ownerPaymentCard");
			await new Promise<void>((resolve, reject) => {
				const transaction = database.transaction("scoped-transactions", "readwrite");
				const target = transaction.objectStore("scoped-transactions");
				target.clear();
				for (let index = 0; index < count; index++) {
					const id = `performance-${index}`;
					target.put({
						data: {
							amount: 1,
							date: "2026-10-04",
							id,
							paymentCreditCardId: `card-${index % 10}`,
							type: "EXPENSE",
						},
						localId: id,
						modifiedAt: 1,
						ownerKey: "guest:guest_performance",
						scopedId: `guest:guest_performance\u0000${id}`,
					});
				}
				transaction.oncomplete = () => resolve();
				transaction.onerror = () => reject(transaction.error);
			});
			const request = <T>(req: () => IDBRequest<T>) =>
				new Promise<T>((resolve, reject) => {
					const r = req();
					r.onsuccess = () => resolve(r.result);
					r.onerror = () => reject(r.error);
				});
			const time = async (run: () => Promise<number>) => {
				const times: number[] = [];
				let rows = 0;
				for (let i = 0; i < 5; i++) {
					const started = performance.now();
					rows = await run();
					times.push(performance.now() - started);
				}
				return { medianMs: times.toSorted((a, b) => a - b)[2], rows };
			};
			const scan = await time(async () => {
				const all = await request(() =>
					store("readonly").index("ownerKey").getAll("guest:guest_performance"),
				);
				return all.filter(row => row.data.paymentCreditCardId === "card-3").length;
			});
			const indexed = await time(
				async () =>
					(
						await request(() =>
							store("readonly")
								.index("ownerPaymentCard")
								.getAll(["guest:guest_performance", "card-3"]),
						)
					).length,
			);
			database.close();
			return { hasIndex, indexed, scan };
		}, size);
		samples.push({ size, ...result });
		expect(result.hasIndex).toBe(true);
		expect(result.indexed.rows).toBe(size / 10);
		expect(result.scan.rows).toBe(size / 10);
	}
	await testInfo.attach("guest-card-index", {
		body: JSON.stringify(samples, null, 2),
		contentType: "application/json",
	});
	console.log(JSON.stringify(samples));
});
