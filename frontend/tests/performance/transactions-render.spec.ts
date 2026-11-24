import { expect, test } from "@playwright/test";

const DAYS = 400;
const PER_DAY = 8;

test("long transaction list renders faster with off-screen day sections skipped", async ({
	page,
	baseURL,
}, testInfo) => {
	await page.route("**/*", route =>
		new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort("blockedbyclient"),
	);
	await page.addInitScript(() => {
		localStorage.setItem(
			"zaimu-auth",
			JSON.stringify({ state: { guestId: "guest_performance", isGuestMode: true }, version: 0 }),
		);
		localStorage.setItem(
			"zaimu-yield-calendar-v1",
			JSON.stringify({
				countries: [{ code: "BR", name: "Brasil" }],
				coverage: [],
				currencyCountries: [{ countryCode: "BR", currency: "BRL" }],
				holidays: [],
			}),
		);
	});
	await page.clock.setFixedTime(new Date("2026-10-04T12:00:00-03:00"));
	await page.goto("/settings");
	await expect(page.getByRole("heading", { exact: true, name: "Ajustes" })).toBeVisible();
	await page.evaluate(
		async ({ days, perDay }) => {
			const database = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open("zaimu-local");
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			await new Promise<void>((resolve, reject) => {
				const transaction = database.transaction("scoped-transactions", "readwrite");
				const store = transaction.objectStore("scoped-transactions");
				store.clear();
				for (let day = 0; day < days; day++) {
					const date = new Date(Date.UTC(2026, 9, 3) - day * 86400000).toISOString().slice(0, 10);
					for (let n = 0; n < perDay; n++) {
						const id = `render-${day}-${n}`;
						store.put({
							data: {
								amount: 1000 + n,
								date,
								description: `Compra ${day}-${n}`,
								id,
								time: `${String(8 + n).padStart(2, "0")}:00`,
								type: "EXPENSE",
							},
							localId: id,
							modifiedAt: 1,
							ownerKey: "guest:guest_performance",
							scopedId: `guest:guest_performance\u0000${id}`,
						});
					}
				}
				transaction.oncomplete = () => resolve();
				transaction.onerror = () => reject(transaction.error);
			});
			database.close();
		},
		{ days: DAYS, perDay: PER_DAY },
	);
	const results: Record<string, unknown> = {};
	for (const mode of ["visible", "auto"] as const) {
		await page.goto("/transactions");
		await expect(page.getByTestId("transaction-day").first()).toBeVisible({ timeout: 60000 });
		await page.addStyleTag({
			content: `[data-testid="transaction-day"]{content-visibility:${mode}!important}*{animation:none!important;transition:none!important}`,
		});
		await page.evaluate(() => ((window as unknown as { __long: number[] }).__long = []));
		await page.evaluate(() =>
			new PerformanceObserver(list =>
				(window as unknown as { __long: number[] }).__long.push(
					...list.getEntries().map(e => e.duration),
				),
			).observe({ type: "longtask" }),
		);
		const measured = await page.evaluate(async () => {
			const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]');
			const scroller =
				viewport && viewport.scrollHeight > viewport.clientHeight
					? viewport
					: document.scrollingElement!;
			const frames: number[] = [];
			let last = performance.now();
			let stop = false;
			const tick = (now: number) => {
				frames.push(now - last);
				last = now;
				if (!stop) requestAnimationFrame(tick);
			};
			requestAnimationFrame(tick);
			for (let step = 0; step < 30; step++) {
				scroller.scrollTop += 1500;
				await new Promise(resolve => setTimeout(resolve, 60));
			}
			stop = true;
			const toggled = performance.now();
			document.body.style.zoom = "1.0001";
			void document.body.offsetHeight;
			const relayoutMs = performance.now() - toggled;
			document.body.style.zoom = "";
			return {
				days: document.querySelectorAll('[data-testid="transaction-day"]').length,
				domNodes: document.getElementsByTagName("*").length,
				frameP95: frames.toSorted((a, b) => a - b)[Math.floor(frames.length * 0.95)],
				longTasks: (window as unknown as { __long: number[] }).__long,
				relayoutMs,
			};
		});
		results[mode] = measured;
	}
	for (const [name, size] of [
		["desktop", { height: 900, width: 1280 }],
		["mobile", { height: 844, width: 390 }],
	] as const) {
		await page.setViewportSize(size);
		await page.goto("/transactions");
		await expect(page.getByTestId("transaction-day").first()).toBeVisible({ timeout: 60000 });
		await page.screenshot({ path: `/tmp/zaimu-browser-performance/transactions-${name}.png` });
	}
	console.log(JSON.stringify(results));
	await testInfo.attach("transactions-render", {
		body: JSON.stringify(results, null, 2),
		contentType: "application/json",
	});
});
