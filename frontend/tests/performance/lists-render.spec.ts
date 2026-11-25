import { expect, type Page, test } from "@playwright/test";

const ROUNDS = 7;
const RECURRENCES = 300;
const PEOPLE = 200;
const EVENTS = 400;
const SCREENSHOTS = "/tmp/zaimu-browser-performance";

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;

async function seed(page: Page) {
	await page.evaluate(
		async ({ events, people, recurrences }) => {
			const database = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open("zaimu-local");
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const row = (id: string, data: unknown) => ({
				data,
				localId: id,
				modifiedAt: 1,
				ownerKey: "guest:guest_performance",
				scopedId: `guest:guest_performance\u0000${id}`,
			});
			await new Promise<void>((resolve, reject) => {
				const names = ["scoped-recurrences", "scoped-debtPeople", "scoped-debtEvents"];
				const transaction = database.transaction(names, "readwrite");
				for (const name of names) transaction.objectStore(name).clear();
				for (let n = 0; n < recurrences; n++) {
					const id = `recurrence-${n}`;
					transaction.objectStore("scoped-recurrences").put(
						row(id, {
							amount: 1000 + n,
							createdAt: "2026-01-01T00:00:00.000Z",
							dayOfMonth: (n % 28) + 1,
							id,
							interval: 1,
							isActive: n % 10 !== 0,
							materializedThrough: "2026-12-31",
							movement: n % 4 === 0 ? "INCOME" : "EXPENSE",
							name: `Recorrência ${n}`,
							startDate: "2026-01-01",
							unit: "MONTH",
							updatedAt: "2026-01-01T00:00:00.000Z",
							userId: "guest_performance",
						}),
					);
				}
				for (let n = 0; n < people; n++) {
					const id = `person-${n}`;
					transaction.objectStore("scoped-debtPeople").put(
						row(id, {
							accountEmail: null,
							balance: 0,
							connectionStatus: null,
							events: [],
							id,
							isZaimuUser: false,
							name: `Pessoa ${n}`,
						}),
					);
					const count = n === 0 ? events : 2;
					for (let e = 0; e < count; e++) {
						const eventId = `event-${n}-${e}`;
						transaction.objectStore("scoped-debtEvents").put(
							row(eventId, {
								amount: 5000 + e,
								createdAt: "2026-10-01T00:00:00.000Z",
								currency: "BRL",
								date: new Date(Date.UTC(2026, 9, 3) - e * 86400000)
									.toISOString()
									.slice(0, 10),
								debtPersonId: id,
								description: `Lançamento ${n}-${e}`,
								effect: e % 2 ? -(5000 + e) : 5000 + e,
								id: eventId,
								kind: "ORIGIN",
								updatedAt: "2026-10-01T00:00:00.000Z",
							}),
						);
					}
				}
				transaction.oncomplete = () => resolve();
				transaction.onerror = () => reject(transaction.error);
			});
			database.close();
		},
		{ events: EVENTS, people: PEOPLE, recurrences: RECURRENCES },
	);
}

// Alternates both modes on the same loaded page so they share data, fonts and host load.
async function relayout(page: Page) {
	const result: Record<string, { dom: number; ms: number[] }> = {
		auto: { dom: 0, ms: [] },
		visible: { dom: 0, ms: [] },
	};
	for (let round = 0; round < ROUNDS; round++)
		for (const mode of ["visible", "auto"] as const) {
			await page.evaluate(m => {
				document.getElementById("cv-override")?.remove();
				const style = document.createElement("style");
				style.id = "cv-override";
				style.textContent = `[class*="content-visibility:auto"]{content-visibility:${m}!important}*{animation:none!important;transition:none!important}`;
				document.head.append(style);
			}, mode);
			const ms = await page.evaluate(async () => {
				await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
				const started = performance.now();
				document.body.style.zoom = "1.0001";
				void document.body.offsetHeight;
				const elapsed = performance.now() - started;
				document.body.style.zoom = "";
				void document.body.offsetHeight;
				return elapsed;
			});
			result[mode]!.ms.push(ms);
			result[mode]!.dom = await page.evaluate(() => document.getElementsByTagName("*").length);
		}
	return Object.fromEntries(
		Object.entries(result).map(([mode, value]) => [
			mode,
			{
				domNodes: value.dom,
				medianMs: Math.round(median(value.ms) * 10) / 10,
				samples: value.ms.map(Math.round),
			},
		]),
	);
}

test("long lists skip layout of off-screen items", async ({ page, baseURL }, testInfo) => {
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
	await seed(page);
	const results: Record<string, unknown> = {};

	await page.goto("/recurring");
	await expect(page.getByText("Recorrência 1", { exact: true })).toBeVisible({ timeout: 60000 });
	results.recurring = await relayout(page);

	await page.goto("/debts");
	await expect(page.getByText("Pessoa 1", { exact: true })).toBeVisible({ timeout: 60000 });
	results.debtPeople = await relayout(page);

	await page.getByRole("button", { name: "Ver lançamentos" }).first().click();
	await expect(page.getByText("Lançamento 0-0", { exact: true })).toBeVisible({ timeout: 60000 });
	for (let step = 0; step < 6; step++) {
		await page
			.getByRole("dialog")
			.locator('[data-slot="scroll-area-viewport"]')
			.last()
			.evaluate(node => {
				node.scrollTop = node.scrollHeight;
			});
		await page.waitForTimeout(400);
	}
	results.debtEvents = await relayout(page);
	await page.evaluate(() => document.getElementById("cv-override")?.remove());

	for (const [name, size] of [
		["desktop", { height: 900, width: 1280 }],
		["mobile", { height: 844, width: 390 }],
	] as const) {
		await page.setViewportSize(size);
		for (const route of ["recurring", "debts"]) {
			await page.goto(`/${route}`);
			await expect(
				page.getByText(route === "debts" ? "Pessoa 1" : "Recorrência 1", { exact: true }),
			).toBeVisible({ timeout: 60000 });
			await page.screenshot({ path: `${SCREENSHOTS}/${route}-${name}.png`, timeout: 60000 });
		}
		await page.getByRole("button", { name: "Ver lançamentos" }).first().click();
		await expect(page.getByText("Lançamento 0-0", { exact: true })).toBeVisible({ timeout: 60000 });
		await page.waitForTimeout(1000);
		await page.screenshot({ path: `${SCREENSHOTS}/debt-events-${name}.png`, timeout: 60000 });
	}
	console.log(JSON.stringify(results));
	await testInfo.attach("lists-render", {
		body: JSON.stringify(results, null, 2),
		contentType: "application/json",
	});
});
