import { expect, test } from "@playwright/test";
import type { BankSyncSyncStatus } from "../../src/lib/api";
import type { BankSyncConnectionSummary } from "../../src/routes/settings/bank-sync/components/types";

const TARGET_URL = process.env.BANK_SYNC_BROWSER_URL ?? "http://127.0.0.1:55441";
test("Bank sync connection flow, bindings, review, return triggers and disconnect on desktop/mobile", async ({
	page,
}) => {
	await page.routeWebSocket("**", socket => socket.close());
	const errors: string[] = [];
	page.on("pageerror", error => errors.push(error.message));
	let rejectConnection = true,
		rejectSync = false,
		connectBodies: unknown[] = [],
		statusAfterRefresh = "AWAITING_AUTHORIZATION";
	let connections: BankSyncConnectionSummary[] = [];
	let country = "BR";
	const overview = () => ({
		connections,
		country,
		lastQueriedAt: null,
		providers: [
			{
				available: country === "BR",
				countries: ["BR"],
				credentials:
					country === "BR"
						? {
								business: { digits: 14, label: "CNPJ", mask: "00.000.000/0000-00" },
								personal: { digits: 11, label: "CPF", mask: "000.000.000-00" },
							}
						: null,
				id: "POLP",
				name: "Polp",
			},
		],
	});
	const account = {
		assets: [{ assetCode: "BRL", balance: "0" }],
		balance: 0,
		createdAt: "2026-01-01",
		id: "local",
		institution: null,
		name: "Conta local",
		type: "CHECKING",
		updatedAt: "2026-01-01",
		userId: "owner",
	};
	let run: BankSyncSyncStatus["run"] = null,
		reviews: BankSyncSyncStatus["reviews"] = [];
	await page.route("**/*", async route => {
		const req = route.request(),
			url = new URL(req.url()),
			path = url.pathname.replace(/^\/api(?=\/)/, "");
		if (url.origin === TARGET_URL) return route.continue();
		// No outbound requests: all API responses mocked locally, external assets blocked.
		if (
			!["127.0.0.1", "localhost"].includes(url.hostname) &&
			!["fetch", "xhr"].includes(req.resourceType())
		)
			return route.abort();

		let data: unknown = [];
		if (path.includes("/auth/get-session"))
			data = {
				session: { expiresAt: "2099-01-01T00:00:00Z", id: "test-session", userId: "owner" },
				user: {
					createdAt: "2026-01-01",
					email: "owner@example.test",
					emailVerified: true,
					id: "owner",
					name: "Owner",
					updatedAt: "2026-01-01",
				},
			};
		else if (path === "/bank-sync/" && req.method() === "DELETE") {
			connections = [];
			data = { success: true };
		} else if (path === "/bank-sync/") data = overview();
		else if (path === "/yield-calendar")
			data = {
				countries: [{ code: "BR", currencies: ["BRL"], holidays: [], name: "Brasil" }],
				coverage: [],
			};
		else if (path === "/country-preferences") data = { preferredCountry: country };
		else if (path === "/bank-sync/countries") data = { countries: ["BR"] };
		else if (path === "/bank-sync/providers/POLP/institutions")
			data = [
				{
					financialInstitutionId: null,
					id: "inst-ok",
					logoUrl: null,
					name: "Banco simulado",
					status: "OPERATIONAL",
					type: "PERSONAL",
				},
				{
					financialInstitutionId: null,
					id: "inst-biz",
					logoUrl: null,
					name: "Banco empresarial",
					status: "UNAVAILABLE",
					type: "BOTH",
				},
			];
		else if (path === "/bank-sync/connections" && req.method() === "POST") {
			if (rejectConnection) {
				rejectConnection = false;
				return route.fulfill({
					body: JSON.stringify({ error: "Banco indisponível no momento." }),
					contentType: "application/json",
					status: 422,
				});
			}
			connectBodies.push(req.postDataJSON());
			connections = [
				{
					bankName: "Banco simulado",
					bankUpdatedAt: null,
					bindings: [],
					externalId: "consent",
					id: "connection",
					institutionId: "inst-ok",
					logoUrl: null,
					provider: "POLP",
					remoteAccounts: [],
					status: "AWAITING_AUTHORIZATION",
				},
			];
			data = {
				authorizeUrl: "https://bank.example.test/authorize",
				availableAt: null,
				connection: connections[0],
			};
		} else if (path === "/bank-sync/connections/connection/refresh") {
			connections[0].status = statusAfterRefresh;
			if (statusAfterRefresh === "AUTHORISED")
				connections[0].remoteAccounts = [
					{ currencyCode: "BRL", id: "remote", kind: "BANK", name: "Conta bancária" },
				];
			data = overview();
		} else if (path === "/bank-sync/connections/connection/bindings") {
			const input = req.postDataJSON();
			connections[0].bindings = input.financialAccountId
				? [{ connectionId: "connection", id: "binding", ...input }]
				: [];
			data = { success: true };
		} else if (path === "/bank-sync/sync" && req.method() === "POST") {
			if (rejectSync && req.postDataJSON()?.force) {
				rejectSync = false;
				return route.fulfill({
					body: JSON.stringify({
						error: "Limite de consultas atingido. Tente novamente mais tarde.",
					}),
					contentType: "application/json",
					status: 429,
				});
			}
			data = { runId: connections[0]?.bindings.length ? "run" : null };
		} else if (path === "/bank-sync/sync") data = { reviews, run };
		else if (path === "/financial-accounts" || path === "/financial-accounts/") data = [account];
		else if (path === "/credit-cards" || path === "/credit-cards/")
			data = [
				{
					accountName: "Cartão local",
					creditLimit: 1000,
					dueDay: 10,
					financialAccountId: "card-account",
					id: "card",
					statementDay: 1,
					statements: [],
				},
			];
		else if (path === "/credit-card-imports/card-review")
			data = {
				creditCardId: "card",
				dueDate: "2026-02-10",
				fileName: "Sincronização bancária - revisão",
				hasMore: false,
				id: "card-review",
				items: [
					{
						createdAt: "2026-01-15",
						currentInstallment: 1,
						description: "Compra incompleta",
						duplicates: [],
						id: "incomplete-purchase",
						installmentAmount: 50,
						installments: 2,
						isSelected: true,
						isStatementCharge: false,
						metadataMissing: ["total", "calendar"],
						purchaseDate: "2026-01-15",
						tagIds: [],
						tags: [],
						totalAmount: 0,
						updatedAt: "2026-01-15",
					},
				],
				nextCursor: null,
				pendingItemCount: 1,
				provider: "BANK_SYNC",
				statementDate: "2026-02-01",
				status: "PENDING",
			};
		else if (path === "/transaction-imports/review")
			data = {
				fileName: "Sincronização bancária - revisão",
				financialAccountId: "local",
				hasMore: false,
				id: "review",
				items: [
					{
						amount: 100,
						createdAt: "2026-01-15",
						date: "2026-01-15",
						description: "Pagamento da fatura",
						duplicateReason: null,
						duplicates: [],
						id: "payment-review",
						isDuplicateIgnored: false,
						isHidden: false,
						isReconciled: false,
						isSelected: true,
						originFinancialAccountId: "local",
						requiresPaymentCard: true,
						tagIds: [],
						tags: [],
						transferSuggestions: [],
						type: "EXPENSE",
						updatedAt: "2026-01-15",
					},
				],
				nextCursor: null,
				pendingItemCount: 1,
				provider: "BANK_SYNC",
				status: "PENDING",
			};
		return route.fulfill({ body: JSON.stringify(data), contentType: "application/json", status: 200 });
	});
	await page.goto(`${TARGET_URL}/settings/bank-sync`, { waitUntil: "commit" });
	await expect(page.getByRole("heading", { exact: true, name: "Sincronização bancária" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Conectar banco" })).toBeVisible();
	await page.getByRole("button", { name: "Banco empresarial" }).click();
	await expect(page.getByText("instabilidade", { exact: false })).toBeVisible();
	await expect(page.getByLabel("Conexão empresarial")).toBeVisible();
	await page.getByRole("button", { name: "Banco simulado" }).click();
	await expect(page.getByLabel("Conexão empresarial")).toHaveCount(0);
	await expect(page.getByText("Produtos", { exact: true })).toHaveCount(0);
	await page.getByLabel("CPF").fill("12345678909");
	await expect(page.getByLabel("CPF")).toHaveValue("123.456.789-09");
	await page.getByRole("button", { name: "Conectar banco" }).click();
	await expect(page.getByRole("alert").filter({ hasText: "indisponível" })).toBeVisible();
	// Simulate only the native opener, after browser startup, without opening an external service.
	await page.evaluate(() => {
		const calls: string[] = [];
		Object.assign(window, {
			__authorizeOpenCalls: calls,
			__TAURI_INTERNALS__: {
				invoke: async (command: string, args: { url: string }) => {
					if (command !== "plugin:opener|open_url") throw new Error("Unexpected native command");
					calls.push(args.url);
				},
			},
			isTauri: true,
		});
	});
	await page.getByRole("button", { name: "Conectar banco" }).click();
	await expect
		.poll(() =>
			page.evaluate(
				() => (window as unknown as { __authorizeOpenCalls: string[] }).__authorizeOpenCalls,
			),
		)
		.toEqual(["https://bank.example.test/authorize"]);
	expect(connectBodies).toEqual([
		expect.objectContaining({ institutionId: "inst-ok", provider: "POLP", taxId: "12345678909" }),
	]);
	// Every product is requested: the form no longer sends a product list.
	expect(connectBodies[0]).not.toHaveProperty("products");
	await expect(page.getByText("expira em cerca de 1 minuto", { exact: false }).first()).toBeVisible();
	await expect(page.getByText("Aguardando autorização no banco")).toBeVisible();
	await page.evaluate(() => {
		Reflect.deleteProperty(window, "isTauri");
		Reflect.deleteProperty(window, "__TAURI_INTERNALS__");
		Reflect.deleteProperty(window, "__authorizeOpenCalls");
	});
	statusAfterRefresh = "AUTHORISED";
	await page.getByRole("button", { name: "Verificar autorização" }).click();
	await expect(page.getByText("Autorizada")).toBeVisible();
	await page.getByRole("combobox", { name: "Destino local" }).click();
	await page.getByRole("option", { name: "Conta local" }).click();
	await page.getByRole("button", { name: "Salvar vínculo" }).click();
	await expect(page.getByRole("button", { exact: true, name: "Pausar" })).toBeVisible();
	await page.getByRole("button", { exact: true, name: "Pausar" }).click();
	await expect(page.getByRole("button", { exact: true, name: "Retomar" })).toBeVisible();
	await page.getByRole("button", { exact: true, name: "Retomar" }).click();
	await expect(page.getByRole("button", { exact: true, name: "Pausar" })).toBeVisible();
	run = {
		errors: [],
		finishedAt: "2026-10-03T00:01:00Z",
		id: "run",
		imported: 9,
		linked: 0,
		pending: 1,
		processed: 10,
		startedAt: "2026-10-03T00:00:00Z",
		status: "COMPLETED",
	};
	reviews = [{ count: 1, importId: "review", kind: "TRANSACTION" }];
	await page.getByRole("button", { name: "Buscar agora" }).click();
	await expect(page.getByText("9 importados", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Revisar 1 registro" }).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.getByRole("button", { exact: true, name: "Editar" }).click();
	const paymentDialog = page.getByRole("dialog").last();
	await expect(paymentDialog.getByRole("button", { exact: true, name: "Salvar" })).toBeDisabled();
	await paymentDialog.getByRole("combobox", { name: "Cartão para pagar" }).click();
	await page.getByRole("option", { name: "Cartão local" }).click();
	await expect(paymentDialog.getByRole("button", { exact: true, name: "Salvar" })).toBeEnabled();
	await paymentDialog.getByRole("button", { exact: true, name: "Descartar" }).click();
	await page.keyboard.press("Escape");
	reviews = [{ count: 1, importId: "card-review", kind: "PURCHASE" }];
	await page.getByRole("button", { name: "Buscar agora" }).click();
	await page.getByRole("button", { name: "Revisar 1 registro" }).click();
	await page.getByRole("button", { exact: true, name: "Editar" }).click();
	const purchaseDialog = page.getByRole("dialog").last();
	await expect(purchaseDialog.getByText("Complete os campos obrigatórios", { exact: false })).toBeVisible();
	await expect(purchaseDialog.getByRole("button", { exact: true, name: "Salvar" })).toBeDisabled();
	await expect(purchaseDialog.getByRole("textbox", { name: "Fechamento da fatura" })).toBeVisible();
	await expect(purchaseDialog.getByRole("textbox", { name: "Vencimento da fatura" })).toBeVisible();
	await purchaseDialog.getByRole("button", { exact: true, name: "Descartar" }).click();
	await page.keyboard.press("Escape");
	await page.setViewportSize({ height: 844, width: 390 });
	await expect(page.getByRole("heading", { exact: true, name: "Sincronização bancária" })).toBeVisible();
	// The mobile shell lazy-loads the screen; scrolling before it renders would be lost.
	await expect(
		page.locator("main").getByRole("button", { exact: true, name: "Desconectar sincronização" }),
	).toBeAttached();
	const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
	if (!noOverflow) throw new Error("Horizontal overflow on mobile");
	// The shell owns mobile scrolling. A capped nested viewport clipped the setup cards.
	await expect(page.locator("main [data-slot='scroll-area-viewport']")).toHaveCount(0);
	await page.screenshot({ fullPage: true, path: "/tmp/zaimu-bank-sync-mobile.png" });
	await page.mouse.move(195, 120);
	// Wheel steps are clamped by the shell scroller, so keep scrolling until the bottom action is reachable.
	await expect
		.poll(async () => {
			await page.mouse.wheel(0, 2000);
			return page
				.getByRole("button", { exact: true, name: "Desconectar sincronização" })
				.evaluate(element => {
					const bounds = element.getBoundingClientRect();
					const navigation = document.querySelector('[aria-label="Navegação móvel"]');
					return bounds.top >= 0 && bounds.bottom < (navigation?.getBoundingClientRect().top ?? 0);
				});
		})
		.toBe(true);
	await page.screenshot({ fullPage: true, path: "/tmp/zaimu-bank-sync-mobile-bottom.png" });
	const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
	if (stored.includes("12345678909")) throw new Error("Tax ID persisted in browser storage");
	rejectSync = true;
	await page.getByRole("button", { name: "Buscar agora" }).click();
	await expect(
		page.getByText("Muitas solicitações. Aguarde um instante e tente novamente.", { exact: false }),
	).toBeVisible();
	await expect(page).toHaveURL(`${TARGET_URL}/settings/bank-sync`);
	await page.getByRole("button", { exact: true, name: "Desconectar sincronização" }).click();
	await page
		.getByRole("button", {
			name: "Desconectar todas as conexões e apagar vínculos? Histórico será preservado.",
		})
		.click();
	await expect(page.getByText("Nenhuma conexão ainda. Conecte um banco acima para começar.")).toBeVisible();
	// Countries without a provider see no connection form and no tax document field.
	country = "US";
	await page.reload({ waitUntil: "commit" });
	await expect(page.getByText("ainda não está disponível para", { exact: false })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Conectar banco" })).toHaveCount(0);
	await expect(page.getByLabel("CPF")).toHaveCount(0);
	expect(errors).toEqual([]);
});
