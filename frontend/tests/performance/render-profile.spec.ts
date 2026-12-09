import { expect, type Page, test } from "@playwright/test";

/**
 * React commit profiling for the transactions and dashboard screens in guest mode
 * (real IndexedDB, no network). It needs the development React build, so run it with
 * `bun run performance:render` (Vite dev server). The init script installs a minimal
 * DevTools hook and, on every commit, walks the fiber tree and records which
 * components performed work (`PerformedWork` flag) and their self `actualDuration`.
 * Dev StrictMode double render is not part of `actualDuration`; absolute ms are
 * diagnostic, the commit and render counts are the comparable signal.
 */

interface ComponentStat {
	name: string;
	renders: number;
	selfMs: number;
}
interface WindowProfile {
	commits: number;
	commitMs: number;
	components: ComponentStat[];
	/** Rendered components whose nearest composite ancestor did not render: the update origins. */
	triggers: ComponentStat[];
}
interface Profiler {
	start(): void;
	stop(): WindowProfile;
}
declare global {
	interface Window {
		__renderProfiler: Profiler;
	}
}

const profileInitScript = () => {
	const PERFORMED_WORK = 1;
	const tags = new Set([0, 1, 11, 14, 15]);
	let recording = false;
	let commits = 0;
	let commitMs = 0;
	let stats = new Map<string, ComponentStat>();
	let triggers = new Map<string, ComponentStat>();
	const nameOf = (fiber: { type: unknown }) => {
		const type = fiber.type as {
			$$typeof?: symbol;
			displayName?: string;
			name?: string;
			render?: { displayName?: string; name?: string };
			type?: { displayName?: string; name?: string };
		} | null;
		if (!type) return "(unknown)";
		if (typeof type === "function") return type.displayName || type.name || "(anonymous)";
		const inner = type.render ?? type.type;
		return type.displayName || inner?.displayName || inner?.name || "(anonymous)";
	};
	interface Fiber {
		actualDuration: number;
		alternate: Fiber | null;
		child: Fiber | null;
		flags: number;
		sibling: Fiber | null;
		tag: number;
		type: unknown;
	}
	// Same rule as the React DevTools profiler: a subtree whose first child is shared with the
	// alternate fiber was bailed out, so its stale `PerformedWork` flags must not be counted.
	const visit = (fiber: Fiber, ancestorRendered = false) => {
		let rendered = ancestorRendered;
		if (tags.has(fiber.tag) && fiber.flags & PERFORMED_WORK) {
			rendered = true;
			let children = 0;
			for (let child = fiber.child; child; child = child.sibling) children += child.actualDuration || 0;
			const name = nameOf(fiber);
			const stat = stats.get(name) ?? { name, renders: 0, selfMs: 0 };
			stat.renders++;
			stat.selfMs += Math.max(0, (fiber.actualDuration || 0) - children);
			stats.set(name, stat);
			if (!ancestorRendered) {
				const trigger = triggers.get(name) ?? { name, renders: 0, selfMs: 0 };
				trigger.renders++;
				trigger.selfMs += Math.max(0, fiber.actualDuration || 0);
				triggers.set(name, trigger);
			}
		}
		if (fiber.child && (!fiber.alternate || fiber.child !== fiber.alternate.child))
			for (let child: Fiber | null = fiber.child; child; child = child.sibling) visit(child, rendered);
	};
	const walk = (root: Fiber) => visit(root);
	let nextId = 1;
	Object.assign(window, {
		__REACT_DEVTOOLS_GLOBAL_HOOK__: {
			checkDCE() {},
			inject: () => nextId++,
			isDisabled: false,
			onCommitFiberRoot(_id: number, root: { current: Fiber }) {
				if (!recording) return;
				commits++;
				commitMs += root.current.actualDuration || 0;
				walk(root.current);
			},
			onCommitFiberUnmount() {},
			onPostCommitFiberRoot() {},
			renderers: new Map(),
			supportsFiber: true,
		},
		__renderProfiler: {
			start() {
				commits = 0;
				commitMs = 0;
				stats = new Map();
				triggers = new Map();
				recording = true;
			},
			stop() {
				recording = false;
				return {
					commitMs,
					commits,
					components: [...stats.values()].sort(
						(a, b) => b.renders - a.renders || b.selfMs - a.selfMs,
					),
					triggers: [...triggers.values()].sort(
						(a, b) => b.renders - a.renders || b.selfMs - a.selfMs,
					),
				};
			},
		},
	});
};

const seedGuestData = async (page: Page) => {
	await page.evaluate(async () => {
		const { dataService } = await import("/src/lib/dataService.ts");
		const account = await dataService.accounts.create({
			countryCode: "BR",
			institutionName: "Banco Perfil",
			name: "Conta perfil",
			type: "CHECKING",
			yieldCurrency: "BRL",
		});
		const start = new Date("2026-04-01T12:00:00-03:00").getTime();
		for (let index = 0; index < 360; index++) {
			// Two to three movements per day over the last ~150 days, newest at 2026-10-04.
			const date = new Date(start + Math.floor(index / 2.4) * 86_400_000).toISOString().slice(0, 10);
			const income = index % 5 === 0;
			await dataService.transactions.create({
				amount: income ? 1500 + index : 20 + (index % 37),
				date,
				description: `${income ? "Entrada" : "Compra"} perfil ${index}`,
				destinationFinancialAccountId: income ? account.id : undefined,
				originFinancialAccountId: income ? undefined : account.id,
				type: income ? "INCOME" : "EXPENSE",
			} as never);
		}
	});
};

const measure = async (page: Page, label: string, action: () => Promise<void>, results: unknown[]) => {
	await page.evaluate(() => window.__renderProfiler.start());
	await action();
	await page.evaluate(
		() =>
			new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
	);
	await page.waitForTimeout(400);
	const profile = await page.evaluate(() => window.__renderProfiler.stop());
	results.push({
		label,
		...profile,
		components: profile.components.slice(0, 40),
		triggers: profile.triggers.slice(0, 10),
	});
};

test("React commits and component renders on transactions and dashboard (guest, IndexedDB)", async ({
	page,
	baseURL,
}, testInfo) => {
	await page.routeWebSocket("**", socket => socket.close());
	await page.route("**/*", route => {
		const url = new URL(route.request().url());
		if (url.origin === baseURL) return route.continue();
		if (url.hostname === "ipapi.co") return route.fulfill({ json: { country_code: "BR" } });
		// Guest mode only needs the public startup reads of the API; everything else stays offline.
		if (url.pathname === "/yield-calendar")
			return route.fulfill({ json: { countries: [], coverage: [] } });
		if (url.pathname === "/currency-preferences")
			return route.fulfill({ json: { effectiveCurrency: "BRL", preferredCurrency: "BRL" } });
		return route.abort("blockedbyclient");
	});
	await page.addInitScript(profileInitScript);
	await page.addInitScript(() =>
		localStorage.setItem(
			"zaimu-auth",
			JSON.stringify({ state: { guestId: "guest_render_profile", isGuestMode: true }, version: 0 }),
		),
	);
	// Optional visual evidence: RENDER_PROFILE_VIEWPORT=390x844 RENDER_PROFILE_SCREENSHOTS=/tmp/dir
	// Default 1440x900: the period picker popover does not fit in the 1280x720 default viewport.
	const viewport = (process.env.RENDER_PROFILE_VIEWPORT ?? "1440x900").split("x").map(Number);
	if (viewport.length === 2) await page.setViewportSize({ height: viewport[1]!, width: viewport[0]! });
	const screenshots = process.env.RENDER_PROFILE_SCREENSHOTS;
	const shot = async (name: string) => {
		if (screenshots) await page.screenshot({ path: `${screenshots}/${name}.png` });
	};
	await page.clock.setFixedTime(new Date("2026-10-04T12:00:00-03:00"));
	await page.goto("/settings");
	await expect(page.getByRole("heading", { exact: true, name: "Ajustes" })).toBeVisible();
	await seedGuestData(page);

	const results: unknown[] = [];

	// Transactions (RENDER_PROFILE_ONLY=dashboard skips them).
	if (process.env.RENDER_PROFILE_ONLY !== "dashboard") {
		await page.goto("/transactions");
		await expect(page.getByRole("heading", { exact: true, name: "Transações" })).toBeVisible();
		await expect(page.locator(".animate-pulse")).toHaveCount(0);
		await page.waitForTimeout(800);
		await shot("transactions-initial");
		await measure(
			page,
			"transactions: scroll loads more pages",
			async () => {
				for (let step = 0; step < 6; step++) {
					await page.mouse.move(600, 500);
					await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
					await page.mouse.wheel(0, 4000);
					await page.waitForTimeout(500);
				}
			},
			results,
		);
		await page.evaluate(() => window.scrollTo(0, 0));
		await shot("transactions-after-scroll");
		await measure(
			page,
			"transactions: open and close create dialog",
			async () => {
				for (let round = 0; round < 3; round++) {
					await page.getByRole("button", { name: "Ações da tela" }).click();
					await page.getByRole("button", { exact: true, name: "Nova transação" }).click();
					await expect(page.getByRole("dialog")).toBeVisible();
					await page.getByRole("button", { exact: true, name: "Fechar" }).click();
					await expect(page.getByRole("dialog")).toHaveCount(0);
				}
			},
			results,
		);
		await measure(
			page,
			"transactions: type search (12 characters)",
			async () => {
				await page.getByLabel("Pesquisar transações").click();
				await page.keyboard.type("Compra perfil", { delay: 60 });
				await page.waitForTimeout(800);
			},
			results,
		);
		await page.getByLabel("Pesquisar transações").fill("");
		await page.waitForTimeout(800);
		await measure(
			page,
			"transactions: change period",
			async () => {
				await page.getByRole("button", { name: "Todas as datas" }).click();
				await page.getByRole("button", { name: "Mês anterior" }).click();
				await page.getByRole("button", { name: "Mês anterior" }).click();
				await page.getByRole("button", { name: /^10 de agosto/ }).click();
				await page.getByRole("button", { name: /^25 de agosto/ }).click();
				await page.getByRole("button", { name: "Aplicar" }).click();
				await page.waitForTimeout(800);
			},
			results,
		);
	}

	// Dashboard.
	await page.goto("/");
	await expect(page.getByRole("heading", { exact: true, name: "Visão geral" })).toBeVisible({
		timeout: 45000,
	});
	await expect(page.locator(".animate-pulse")).toHaveCount(0, { timeout: 30000 });
	await page.waitForTimeout(800);
	await shot("dashboard");
	if (screenshots) {
		await page
			.locator("main section[aria-label='Patrimônio'], main section[aria-label='Entradas e gastos']")
			.first()
			.scrollIntoViewIfNeeded();
		await page.waitForTimeout(2000);
		await shot("dashboard-chart");
		await page.evaluate(() => document.querySelector("main")?.scrollTo?.(0, 0));
	}
	await measure(
		page,
		"dashboard: idle 2 s",
		async () => {
			await page.waitForTimeout(2000);
		},
		results,
	);
	await measure(
		page,
		"dashboard: change period",
		async () => {
			await page.getByRole("button", { name: "Hoje" }).first().click();
			await page.getByRole("button", { name: /^1 de outubro/ }).click();
			await page.getByRole("button", { name: /^30 de outubro/ }).click();
			await page.getByRole("button", { name: "Aplicar" }).click();
			await expect(page.locator("main .animate-pulse")).toHaveCount(0);
			await page.waitForTimeout(600);
		},
		results,
	);
	await measure(
		page,
		"dashboard: open and close create transaction dialog",
		async () => {
			for (let round = 0; round < 3; round++) {
				await page.getByRole("button", { name: "Nova transação" }).click();
				await expect(page.getByRole("dialog")).toBeVisible();
				await page.getByRole("button", { exact: true, name: "Fechar" }).click();
				await expect(page.getByRole("dialog")).toHaveCount(0);
			}
		},
		results,
	);

	await testInfo.attach("render-profile", {
		body: JSON.stringify({ diagnostic: true, results }, null, 2),
		contentType: "application/json",
	});
	const out = process.env.RENDER_PROFILE_OUTPUT;
	if (out) (await import("node:fs")).writeFileSync(out, JSON.stringify(results, null, 2));
	console.log(
		JSON.stringify(
			results.map(item => item),
			null,
			1,
		),
	);
});
