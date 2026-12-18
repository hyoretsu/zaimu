import { polpApiBaseUrl, polpAuthHeaders } from "@zaimu/polp-api";
import { POLP_SIGNATURE_HEADER, verifyPolpWebhook } from "@zaimu/polp-api/webhooks";
import { HttpException } from "~/shared/errors";
import { ConnectionConflict, RemoteNotFound, RemoteRateLimited } from "../../../domain/errors";
import type { BankSyncProvider } from "../../../domain/provider";
import {
	type ConnectInput,
	type ConnectResult,
	FIXED_INCOME_ACCOUNT_PREFIX,
	type Institution,
	type RemoteAccount,
	type RemoteBill,
	type RemoteConnection,
	type RemotePosition,
	type RemoteTransaction,
	type TransactionWindow,
	type WebhookSignal,
} from "../../../domain/remote";
import {
	isRaw,
	mapAccountBalance,
	mapAccountTransaction,
	mapBankAccount,
	mapBill,
	mapCardTransaction,
	mapCreditCard,
	mapFixedIncomeAccount,
	mapFixedIncomePosition,
	mapFixedIncomeTransaction,
	mapInstitution,
	parseWebhookBody,
	type Raw,
	text,
} from "./mapping";

export interface PolpConfig {
	client: string;
	secret: string;
	sandbox?: boolean;
	webhookSecret?: string | null;
}
export interface PolpOptions {
	/** Minimum spacing between requests in this process (the API allows 240 consent reads per minute). */
	minIntervalMs?: number;
	maxPages?: number;
	sleep?: (ms: number) => Promise<void>;
	institutionsTtlMs?: number;
}
type Transport = (input: string, init?: RequestInit) => Promise<Response>;

const unavailable = () => new HttpException("Polp temporariamente indisponível. Tente novamente.", 502);

export class PolpClient implements BankSyncProvider {
	readonly id = "POLP";
	readonly name = "Polp";
	readonly credentials = {
		BR: {
			business: { digits: 14, label: "CNPJ", mask: "00.000.000/0000-00" },
			personal: { digits: 11, label: "CPF", mask: "000.000.000-00" },
		},
	};
	private institutionsCache: { at: number; list: Institution[] } | null = null;
	private nextSlot = 0;
	constructor(
		private readonly config: PolpConfig,
		private readonly transport: Transport = (input, init) => fetch(input, init),
		private readonly options: PolpOptions = {},
	) {}
	static fromEnv(env: Record<string, string | undefined> = process.env) {
		return new PolpClient({
			client: env.POLP_API_CLIENT ?? "",
			sandbox: env.POLP_SANDBOX === "true",
			secret: env.POLP_API_SECRET ?? "",
			webhookSecret: env.POLP_WEBHOOK_SECRET ?? null,
		});
	}
	available() {
		return Boolean(this.config.client && this.config.secret);
	}
	get baseUrl() {
		return polpApiBaseUrl(this.config.sandbox);
	}
	private async throttle() {
		const interval = this.options.minIntervalMs ?? 250;
		if (interval <= 0) return;
		const now = Date.now();
		const slot = Math.max(now, this.nextSlot);
		this.nextSlot = slot + interval;
		if (slot > now)
			await (this.options.sleep ?? (ms => new Promise<void>(r => setTimeout(r, ms))))(slot - now);
	}
	private async send(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
		if (!this.available())
			throw new HttpException("Sincronização bancária indisponível neste servidor", 503);
		await this.throttle();
		let response: Response;
		try {
			response = await this.transport(`${this.baseUrl}${path}`, {
				...init,
				headers: {
					"Content-Type": "application/json",
					...polpAuthHeaders(this.config),
					...init.headers,
				},
				signal: AbortSignal.timeout(30_000),
			});
		} catch {
			throw unavailable();
		}
		if (response.ok) return response;
		// Never retain response bodies, headers or upstream error objects beyond the fields read below.
		const status = response.status;
		if (status === 409) throw await this.conflict(response, init.method ?? "GET", path);
		if (status === 429) {
			const header = Number(response.headers.get("retry-after"));
			throw new RemoteRateLimited(Number.isFinite(header) && header > 0 ? Math.ceil(header) : 60);
		}
		if (status === 401 || status === 403)
			throw new HttpException(
				"Credenciais da sincronização bancária inválidas. Contate o administrador.",
				422,
			);
		if (status === 402)
			throw new HttpException("Serviço de sincronização bancária indisponível no momento", 503);
		if (status === 404) throw new RemoteNotFound();
		if (status >= 400 && status < 500)
			throw new HttpException("Dados rejeitados pelo provedor bancário. Confira as informações.", 422);
		throw new HttpException("Não foi possível consultar o provedor bancário", 502);
	}
	private async conflict(response: Response, method: string, path: string) {
		const body: unknown = await response.json().catch(() => null);
		const root = isRaw(body) ? body : {};
		const inner = isRaw(root.error) ? root.error : isRaw(root.data) ? root.data : {};
		const pick = (key: string) => text(root[key]) ?? text(inner[key]);
		const code = (
			pick("code") ??
			pick("error") ??
			pick("error_code") ??
			pick("type") ??
			""
		).toUpperCase();
		const externalId = pick("consent_id");
		const availableAt = pick("available_at");
		if (code.includes("ALREADY_AUTHORISED"))
			return new ConnectionConflict("ALREADY_AUTHORISED", externalId, null);
		if (code.includes("AUTHORIZATION_LINK_ACTIVE"))
			return new ConnectionConflict("LINK_ACTIVE", externalId, availableAt);
		if (code.includes("CREATION_IN_PROGRESS"))
			return new ConnectionConflict("IN_PROGRESS", externalId, null);
		// Diagnostic only: never the raw body or any tax id. Logged with console.error because, with the
		// collector active, warn records are exported without values and never echoed locally.
		const detail = pick("message") ?? pick("detail") ?? pick("title");
		const safeCode = /^[A-Z0-9_.-]{2,64}$/.test(code) ? code : null;
		console.error(
			JSON.stringify({
				code: safeCode,
				...(process.env.NODE_ENV !== "production"
					? { message: detail?.replace(/\d[\d.\-/\s]{4,}\d/g, "***").slice(0, 200) ?? null }
					: {}),
				method,
				path: path.split("?")[0]!.replace(/\d{6,}/g, "***"),
				status: 409,
				type: "bank_sync_provider_conflict",
			}),
		);
		return new HttpException(
			safeCode
				? `Conflito ao consultar o provedor bancário (${safeCode})`
				: "Conflito ao consultar o provedor bancário",
			409,
		);
	}
	private async json(path: string, init?: RequestInit & { headers?: Record<string, string> }) {
		const body: unknown = await (await this.send(path, init)).json().catch(() => null);
		if (!isRaw(body)) throw new HttpException("Resposta do provedor bancário inválida", 502);
		return body;
	}
	private async one(path: string, init?: RequestInit & { headers?: Record<string, string> }) {
		const body = await this.json(path, init);
		return isRaw(body.data) ? body.data : body;
	}
	/** Cursor pagination (`meta.next_cursor`) with a repeated-cursor guard and a page ceiling. */
	async *pages(path: string, limit?: number): AsyncGenerator<Raw[]> {
		const seen = new Set<string>();
		const maxPages = this.options.maxPages ?? 10_000;
		let cursor: string | null = null;
		for (let page = 0; ; page++) {
			if (page >= maxPages)
				throw new HttpException("Histórico do provedor excedeu o limite de páginas", 502);
			const params = new URLSearchParams();
			if (limit) params.set("limit", String(limit));
			if (cursor) params.set("cursor", cursor);
			const query = params.toString();
			const body = await this.json(
				`${path}${query ? `${path.includes("?") ? "&" : "?"}${query}` : ""}`,
			);
			if (!Array.isArray(body.data) || !body.data.every(isRaw))
				throw new HttpException("Paginação do provedor inválida", 502);
			yield body.data as Raw[];
			const next: unknown = isRaw(body.meta) ? body.meta.next_cursor : null;
			if (next === null || next === undefined || next === "") break;
			if (typeof next !== "string" || next.length > 2000 || seen.has(next))
				throw new HttpException("Cursor do provedor inválido", 502);
			seen.add(next);
			cursor = next;
		}
	}
	private async collect(path: string) {
		const rows: Raw[] = [];
		for await (const page of this.pages(path)) rows.push(...page);
		return rows;
	}
	async institutions() {
		const ttl = this.options.institutionsTtlMs ?? 10 * 60_000;
		if (this.institutionsCache && Date.now() - this.institutionsCache.at < ttl)
			return this.institutionsCache.list;
		const list = (await this.collect("/institutions"))
			.map(mapInstitution)
			.filter((item): item is Institution => item !== null);
		this.institutionsCache = { at: Date.now(), list };
		return list;
	}
	async connect(input: ConnectInput): Promise<ConnectResult> {
		const business = input.businessTaxId?.trim();
		const data = await this.one("/consents", {
			body: JSON.stringify({
				cnpj: business || undefined,
				cpf: input.taxId,
				// Omitted products request every product the institution offers (accounts, cards, credit,
				// investments, exchange), so later modules need no new consent.
				institution_id: input.institutionId,
			}),
			headers: { "x-consent-version": "3" },
			method: "POST",
		});
		const externalId = text(data.id);
		if (!externalId) throw new HttpException("Resposta do provedor bancário inválida", 502);
		return {
			authorizeUrl: text(data.url_to_authenticate),
			availableAt: text(data.available_at),
			externalId,
			status: text(data.status)?.toUpperCase() ?? "AWAITING_AUTHORIZATION",
		};
	}
	async connection(externalId: string): Promise<RemoteConnection> {
		const id = encodeURIComponent(externalId);
		const consent = await this.one(`/consents/${id}`);
		const status = text(consent.status)?.toUpperCase() ?? "UNKNOWN";
		const institution = isRaw(consent.institution) ? consent.institution : {};
		const institutionId = text(consent.institution_id ?? institution.id);
		let bankName = text(institution.name ?? consent.institution_name);
		if (!bankName && institutionId)
			bankName =
				(await this.institutions().catch(() => [])).find(i => i.id === institutionId)?.name ?? null;
		const accounts: RemoteAccount[] = [];
		if (status === "AUTHORISED") {
			for (const raw of await this.collect(`/consents/${id}/accounts`)) {
				const account = mapBankAccount(raw, bankName);
				if (account) accounts.push(account);
			}
			for (const raw of await this.collect(`/consents/${id}/credit-cards`)) {
				const card = mapCreditCard(raw);
				if (card) accounts.push(card);
			}
			// Banks that expose no fixed income answer with an empty list; unconsented products are skipped.
			if ((await this.fixedIncomes(id)).length)
				accounts.push(mapFixedIncomeAccount(externalId, bankName));
		}
		return {
			accounts,
			bankName,
			externalId,
			institutionId,
			status,
			updatedAt: text(consent.updated_at ?? consent.status_updated_at),
		};
	}
	/** Titles of a consent with the product endpoint that lists each. Unconsented or unsupported products are skipped. */
	private async fixedIncomeTitles(encodedConsentId: string) {
		const titles: { product: string; raw: Raw }[] = [];
		for (const product of ["bank-fixed-incomes", "credit-fixed-incomes"])
			try {
				for (const raw of await this.collect(`/consents/${encodedConsentId}/${product}`))
					titles.push({ product, raw });
			} catch (error) {
				const missing = error instanceof RemoteNotFound;
				if (!missing && !(error instanceof HttpException && error.statusCode === 422)) throw error;
			}
		return titles;
	}
	private async fixedIncomes(encodedConsentId: string) {
		return (await this.fixedIncomeTitles(encodedConsentId)).map(title => title.raw);
	}
	/** Movements of every title of the consent behind a fixed-income account. */
	private async *fixedIncomeTransactions(
		account: Pick<RemoteAccount, "id">,
		query: URLSearchParams,
	): AsyncGenerator<RemoteTransaction[]> {
		const consentId = encodeURIComponent(account.id.slice(FIXED_INCOME_ACCOUNT_PREFIX.length));
		for (const { product, raw } of await this.fixedIncomeTitles(consentId)) {
			const titleId = text(raw.id);
			if (!titleId) continue;
			const base = `/${product}/${encodeURIComponent(titleId)}/transactions`;
			try {
				for await (const page of this.pages(`${base}${query.size ? `?${query}` : ""}`, 500)) {
					const mapped: RemoteTransaction[] = [];
					for (const entry of page) {
						const transaction = mapFixedIncomeTransaction(entry, account.id, titleId);
						if (!transaction) throw new HttpException("Transação do provedor inválida", 502);
						mapped.push(transaction);
					}
					yield mapped;
				}
			} catch (error) {
				// A title without a movement feed is not an error: the others still list.
				if (!(error instanceof RemoteNotFound)) throw error;
			}
		}
	}
	async positionBalance(account: Pick<RemoteAccount, "id">): Promise<RemotePosition | null> {
		if (!account.id.startsWith(FIXED_INCOME_ACCOUNT_PREFIX))
			return mapAccountBalance(await this.one(`/accounts/${encodeURIComponent(account.id)}`));
		const consentId = encodeURIComponent(account.id.slice(FIXED_INCOME_ACCOUNT_PREFIX.length));
		return mapFixedIncomePosition(await this.fixedIncomes(consentId));
	}
	async revoke(externalId: string) {
		try {
			await this.send(`/consents/${encodeURIComponent(externalId)}`, { method: "DELETE" });
		} catch (error) {
			if (!(error instanceof RemoteNotFound)) throw error;
		}
	}
	async *transactions(
		account: Pick<RemoteAccount, "id" | "kind">,
		window?: TransactionWindow | null,
	): AsyncGenerator<RemoteTransaction[]> {
		const query = new URLSearchParams(Object.entries(window ?? {}).filter(([, value]) => value));
		if (account.kind === "INVESTMENT") return yield* this.fixedIncomeTransactions(account, query);
		const card = account.kind === "CREDIT";
		const base = `/${card ? "credit-cards" : "accounts"}/${encodeURIComponent(account.id)}/transactions`;
		for await (const page of this.pages(`${base}${query.size ? `?${query}` : ""}`, 500)) {
			const mapped: RemoteTransaction[] = [];
			for (const raw of page) {
				const transaction = card
					? mapCardTransaction(raw, account.id)
					: mapAccountTransaction(raw, account.id);
				if (!transaction) throw new HttpException("Transação do provedor inválida", 502);
				mapped.push(transaction);
			}
			yield mapped;
		}
	}
	async *billTransactions(
		card: Pick<RemoteAccount, "id">,
		bill: Pick<RemoteBill, "id">,
		window?: TransactionWindow | null,
	): AsyncGenerator<RemoteTransaction[]> {
		const query = new URLSearchParams(Object.entries(window ?? {}).filter(([, value]) => value));
		const base = `/bills/${encodeURIComponent(bill.id)}/transactions`;
		for await (const page of this.pages(`${base}${query.size ? `?${query}` : ""}`, 500)) {
			const mapped: RemoteTransaction[] = [];
			for (const raw of page) {
				const transaction = mapCardTransaction(raw, card.id);
				if (!transaction) throw new HttpException("Transação do provedor inválida", 502);
				mapped.push({ ...transaction, billId: transaction.billId ?? bill.id });
			}
			yield mapped;
		}
	}
	async bills(card: Pick<RemoteAccount, "id">) {
		return (await this.collect(`/credit-cards/${encodeURIComponent(card.id)}/bills`))
			.map(mapBill)
			.filter((bill): bill is RemoteBill => bill !== null);
	}
	webhookEnabled() {
		return Boolean(this.config.webhookSecret);
	}
	verifyWebhook(rawBody: string, headers: Headers) {
		return verifyPolpWebhook(rawBody, headers.get(POLP_SIGNATURE_HEADER), this.config.webhookSecret);
	}
	parseWebhook(body: unknown): WebhookSignal | null {
		return parseWebhookBody(body);
	}
}
