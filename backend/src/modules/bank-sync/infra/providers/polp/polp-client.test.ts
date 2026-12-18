import { describe, expect, test } from "bun:test";
import { signPolpWebhook } from "@zaimu/polp-api/webhooks";
import { ConnectionConflict, RemoteRateLimited } from "../../../domain/errors";
import { PolpClient } from "./PolpClient";

const config = { client: "client-id", secret: "client-secret", webhookSecret: "hook-secret" };
const options = { minIntervalMs: 0 };
const make = (transport: (url: string, init?: RequestInit) => Promise<Response>, sandbox = false) =>
	new PolpClient({ ...config, sandbox }, transport, options);

describe("PolpClient requests", () => {
	test("authenticates with headers and honours the sandbox base URL", async () => {
		const seen: Array<{ url: string; headers: Headers }> = [];
		const transport = async (url: string, init?: RequestInit) => {
			seen.push({ headers: new Headers(init?.headers), url });
			return Response.json({ data: [], meta: { next_cursor: null } });
		};
		await make(transport).institutions();
		await make(transport, true).institutions();
		expect(seen[0].url).toBe("https://api.polp.com.br/api/v2/institutions");
		expect(seen[1].url).toBe("https://api.polp.com.br/api/v2/sandbox/institutions");
		expect(seen[0].headers.get("x-api-client")).toBe("client-id");
		expect(seen[0].headers.get("x-api-secret")).toBe("client-secret");
	});
	test("is unavailable without instance credentials and never calls out", async () => {
		let called = false;
		const client = new PolpClient({ client: "", secret: "" }, async () => {
			called = true;
			return Response.json({});
		});
		expect(client.available()).toBe(false);
		await expect(client.institutions()).rejects.toThrow("indisponível");
		expect(called).toBe(false);
	});
	test("follows meta.next_cursor across pages and rejects repeated cursors", async () => {
		const cursors: Array<string | null> = [];
		const client = make(async url => {
			const cursor = new URL(url).searchParams.get("cursor");
			cursors.push(cursor);
			const next = cursor === null ? "a" : cursor === "a" ? "b" : null;
			return Response.json({ data: [{ id: cursor ?? "first" }], meta: { next_cursor: next } });
		});
		const rows = [];
		for await (const page of client.pages("/accounts/1/transactions", 500)) rows.push(...page);
		expect(rows).toHaveLength(3);
		expect(cursors).toEqual([null, "a", "b"]);
		const looping = make(async () => Response.json({ data: [], meta: { next_cursor: "same" } }));
		await expect(
			(async () => {
				for await (const _ of looping.pages("/x")) {
				}
			})(),
		).rejects.toThrow("Cursor");
	});
	test("limits and window filters reach the transactions request", async () => {
		const urls: string[] = [];
		const client = make(async url => {
			urls.push(url);
			return Response.json({ data: [], meta: {} });
		});
		for await (const _ of client.transactions(
			{ id: "card/1", kind: "CREDIT" },
			{ fromUpdatedAt: "2026-01-01T00:00:00Z" },
		)) {
		}
		const url = new URL(urls[0]);
		expect(url.pathname).toBe("/api/v2/credit-cards/card%2F1/transactions");
		expect(url.searchParams.get("fromUpdatedAt")).toBe("2026-01-01T00:00:00Z");
		expect(url.searchParams.get("limit")).toBe("500");
	});
});

describe("PolpClient errors", () => {
	const failing = (
		status: number,
		headers?: Record<string, string>,
		body: unknown = { secret: "upstream-secret" },
	) => make(async () => Response.json(body, { headers, status }));
	test("401, 403 and 402 map to generic messages without upstream content", async () => {
		for (const status of [401, 403]) {
			const error = await failing(status)
				.institutions()
				.catch(e => e);
			expect(error.statusCode).toBe(422);
			expect(error.message).not.toContain("upstream-secret");
			expect(error.message).not.toContain("client-secret");
		}
		const payment = await failing(402, undefined, { payment_url: "https://pay.example" })
			.institutions()
			.catch(e => e);
		expect(payment.statusCode).toBe(503);
		expect(payment.message).not.toContain("pay.example");
	});
	test("429 keeps Retry-After", async () => {
		const error = await failing(429, { "Retry-After": "12" })
			.institutions()
			.catch(e => e);
		expect(error).toBeInstanceOf(RemoteRateLimited);
		expect(error.statusCode).toBe(429);
		expect(error.retryAfterSeconds).toBe(12);
		expect(
			(
				await failing(429)
					.institutions()
					.catch(e => e)
			).retryAfterSeconds,
		).toBe(60);
	});
	test("network failures are a 502", async () => {
		const error = await make(async () => {
			throw new Error("secret leaked in cause");
		})
			.institutions()
			.catch(e => e);
		expect(error.statusCode).toBe(502);
		expect(error.message).not.toContain("secret");
	});
	test("404 on revoke is already revoked; other failures propagate", async () => {
		await expect(failing(404).revoke("consent")).resolves.toBeUndefined();
		await expect(failing(500).revoke("consent")).rejects.toThrow();
	});
});

describe("PolpClient consents", () => {
	const input = { institutionId: "bank", taxId: "12345678901" };
	test("creates a v3 consent and returns the authorization link", async () => {
		let request: { headers: Headers; body: Record<string, unknown> } | null = null;
		const client = make(async (_url, init) => {
			request = { body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) };
			return Response.json({
				data: {
					id: "consent-1",
					status: "AWAITING_AUTHORIZATION",
					url_to_authenticate: "https://bank.example/auth",
				},
			});
		});
		const result = await client.connect(input);
		expect(result).toMatchObject({
			authorizeUrl: "https://bank.example/auth",
			externalId: "consent-1",
			status: "AWAITING_AUTHORIZATION",
		});
		expect(request!.headers.get("x-consent-version")).toBe("3");
		expect(request!.body).toMatchObject({ cpf: "12345678901", institution_id: "bank" });
	});
	test("maps 409 conflict codes without keeping the body", async () => {
		const conflict = (code: string, extra: object = {}) =>
			make(async () => Response.json({ code, consent_id: "consent-9", ...extra }, { status: 409 }))
				.connect(input)
				.catch(e => e);
		const authorised = await conflict("CONSENT_ALREADY_AUTHORISED");
		expect(authorised).toBeInstanceOf(ConnectionConflict);
		expect(authorised).toMatchObject({ externalId: "consent-9", reason: "ALREADY_AUTHORISED" });
		expect(
			await conflict("AUTHORIZATION_LINK_ACTIVE", { available_at: "2026-01-01T00:01:00Z" }),
		).toMatchObject({
			availableAt: "2026-01-01T00:01:00Z",
			reason: "LINK_ACTIVE",
		});
		expect(await conflict("CONSENT_CREATION_IN_PROGRESS")).toMatchObject({ reason: "IN_PROGRESS" });
	});
	test("unknown 409 surfaces the provider code and logs a masked diagnostic", async () => {
		const original = console.error;
		const logs: string[] = [];
		console.error = (line: string) => logs.push(line);
		try {
			const error = await make(async () =>
				Response.json(
					{ error: { code: "CONSENT_SOMETHING_NEW", message: "CPF 12345678901 conflita" } },
					{ status: 409 },
				),
			)
				.connect(input)
				.catch(e => e);
			expect(error.statusCode).toBe(409);
			expect(error.message).toBe("Conflito ao consultar o provedor bancário (CONSENT_SOMETHING_NEW)");
			expect(logs).toHaveLength(1);
			expect(logs[0]).toContain("CONSENT_SOMETHING_NEW");
			expect(logs[0]).not.toContain("12345678901");
		} finally {
			console.error = original;
		}
	});
	test("authorised consents list bank accounts and cards; others stay empty", async () => {
		const status = { value: "AUTHORISED" };
		const client = make(async url => {
			const path = new URL(url).pathname.replace("/api/v2", "");
			if (path === "/consents/c1")
				return Response.json({
					data: { id: "c1", institution: { id: "i", name: "Banco" }, status: status.value },
				});
			if (path === "/consents/c1/accounts")
				return Response.json({
					data: [{ branch_code: "0001", currency: "BRL", id: "a1", number: "123" }],
					meta: {},
				});
			if (path.endsWith("fixed-incomes")) return Response.json({ data: [], meta: {} });
			return Response.json({
				data: [
					{
						id: "k1",
						limits: [{ limit_amount: { amount: "10", currency: "BRL" } }],
						name: "Gold",
						payment_methods: [{ identification_number: "1234" }],
					},
				],
				meta: {},
			});
		});
		expect((await client.connection("c1")).accounts).toEqual([
			{
				accountNumber: "123",
				branchCode: "0001",
				currencyCode: "BRL",
				id: "a1",
				kind: "BANK",
				name: "Banco 0001-123",
			},
			{ currencyCode: "BRL", id: "k1", kind: "CREDIT", lastFourDigits: "1234", name: "Gold 1234" },
		]);
		status.value = "AWAITING_AUTHORIZATION";
		expect((await client.connection("c1")).accounts).toEqual([]);
	});
});

describe("PolpClient webhook", () => {
	const client = make(async () => Response.json({}));
	test("verifies the HMAC signature header and fails closed when unset", () => {
		const body = '{"event":"consents"}';
		const signed = (signature: string) => new Headers({ "x-webhook-signature": signature });
		expect(client.webhookEnabled()).toBe(true);
		expect(client.verifyWebhook(body, signed(signPolpWebhook(body, "hook-secret")))).toBe(true);
		expect(client.verifyWebhook(body, signed(signPolpWebhook(body, "wrong")))).toBe(false);
		expect(client.verifyWebhook(body, new Headers())).toBe(false);
		const unset = new PolpClient({ client: "a", secret: "b" });
		expect(unset.webhookEnabled()).toBe(false);
		expect(unset.verifyWebhook(body, signed(signPolpWebhook(body, "")))).toBe(false);
	});
	test("parses hints and forwards only well-formed window filters", () => {
		expect(
			client.parseWebhook({
				event: "credit_cards.transactions",
				query_parameters: "fromUpdatedAt=2026-01-01T00:00:00Z&toDate=x;%20drop",
				resource: "credit-cards",
				resource_id: "card-1",
			}),
		).toEqual({
			kind: "credit_cards.transactions",
			provider: "POLP",
			resourceId: "card-1",
			window: { fromUpdatedAt: "2026-01-01T00:00:00Z" },
		});
		expect(client.parseWebhook({ event: "unknown", resource_id: "x" })).toBeNull();
		expect(client.parseWebhook({ event: "consents" })).toBeNull();
		expect(
			client.parseWebhook({ event: "funds.transactions", resource: "funds", resource_id: "fund-1" }),
		).toBeNull();
		expect(client.parseWebhook("nope")).toBeNull();
	});
	describe("fixed income", () => {
		const title = (gross: string, reference: string, currency = "BRL") => ({
			balance: { gross_amount: { amount: gross, currency }, reference_date_time: reference },
			investment_type: "CDB",
		});
		const respond =
			(bank: object[], credit: object[] = []) =>
			async (url: string) => {
				if (url.includes("/bank-fixed-incomes"))
					return Response.json({ data: bank, meta: { next_cursor: null } });
				if (url.includes("/credit-fixed-incomes"))
					return Response.json({ data: credit, meta: { next_cursor: null } });
				if (url.endsWith("/consents/c1"))
					return Response.json({ data: { institution: { name: "PicPay" }, status: "AUTHORISED" } });
				return Response.json({ data: [], meta: { next_cursor: null } });
			};
		test("aggregates the titles of a consent into one investment account", async () => {
			const client = make(respond([title("1.5", "2026-12-01T03:00:00Z")]));
			const connection = await client.connection("c1");
			expect(connection.accounts).toEqual([
				{ currencyCode: "BRL", id: "fixed-income:c1", kind: "INVESTMENT", name: "PicPay Renda fixa" },
			]);
		});
		test("a bank without fixed income exposes no investment account", async () => {
			expect((await make(respond([])).connection("c1")).accounts).toEqual([]);
		});
		test("sums gross balances of BRL titles dated by the freshest reading", async () => {
			const client = make(
				respond(
					[
						title("0.5286", "2026-12-01T03:00:00Z"),
						title("3.5018", "2026-12-08T19:19:45Z"),
						title("9", "2026-12-09T10:00:00Z", "USD"),
					],
					[title("10.10", "2026-12-02T12:00:00Z")],
				),
			);
			expect(await client.positionBalance({ id: "fixed-income:c1" })).toEqual({
				amount: "14.13",
				currencyCode: "BRL",
				date: "2026-12-08",
			});
		});
		test("reads a bank account's available balance dated by the São Paulo calendar day", async () => {
			const urls: string[] = [];
			const client = make(async url => {
				urls.push(url);
				return Response.json({
					data: {
						balance: {
							available_amount: { amount: "1500.5", currency: "BRL" },
							update_date_time: "2026-12-10T01:30:00.000000Z",
						},
						id: "acc/1",
					},
				});
			});
			expect(await client.positionBalance({ id: "acc/1" })).toEqual({
				amount: "1500.50",
				currencyCode: "BRL",
				date: "2026-12-09",
			});
			expect(urls).toEqual(["https://api.polp.com.br/api/v2/accounts/acc%2F1"]);
			const empty = make(async () => Response.json({ data: { balance: null } }));
			expect(await empty.positionBalance({ id: "a" })).toBeNull();
		});
		test("investment accounts list the movements of each title", async () => {
			const urls: string[] = [];
			const client = make(async url => {
				urls.push(url);
				if (url.endsWith("/consents/c1/bank-fixed-incomes"))
					return Response.json({ data: [{ id: "t/1" }], meta: { next_cursor: null } });
				if (url.includes("/bank-fixed-incomes/t%2F1/transactions"))
					return Response.json({
						data: [
							{
								credit_debit_type: "SAIDA",
								id: "m1",
								transaction_amount: { amount: "5", currency: "BRL" },
								transaction_date: "2026-12-10",
								type: "RESGATE",
							},
							{
								id: "m2",
								transaction_amount: { amount: "0.12", currency: "BRL" },
								transaction_date: "2026-12-11",
								transaction_type: "ENTRADA",
								type: "JUROS",
							},
						],
						meta: { next_cursor: null },
					});
				return Response.json({ data: [], meta: { next_cursor: null } });
			});
			const pages = [];
			for await (const page of client.transactions({ id: "fixed-income:c1", kind: "INVESTMENT" }))
				pages.push(...page);
			expect(pages.map(t => [t.id, t.amount, t.description])).toEqual([
				["m1", -5, "RESGATE"],
				["m2", 0.12, "JUROS"],
			]);
			expect(urls.some(url => url.includes("/credit-fixed-incomes/"))).toBe(false);
		});
		test("fixed income webhooks become consent signals", () => {
			expect(
				make(async () => Response.json({})).parseWebhook({
					event: "bank_fixed_incomes",
					resource: "consents",
					resource_id: "c1",
				}),
			).toEqual({ kind: "bank_fixed_incomes", provider: "POLP", resourceId: "c1", window: null });
		});
	});
});
