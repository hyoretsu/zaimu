import type { DebtSplitInput, PostAiParseEntryStatus200 } from "@/lib/api";

export type AiEntryDraft = PostAiParseEntryStatus200;
export type AiEntryKind = AiEntryDraft["kind"];
export type AiEntryTarget = NonNullable<AiEntryDraft["account"]>;

export type AiEntryField =
	| "account"
	| "amount"
	| "card"
	| "currency"
	| "date"
	| "debtSplit"
	| "description"
	| "destinationAccount"
	| "installments"
	| "recurrence"
	| "tags";

export const aiEntryFieldLabels: Record<AiEntryField, string> = {
	account: "Conta",
	amount: "Valor",
	card: "Cartão",
	currency: "Moeda",
	date: "Data",
	debtSplit: "Rateio de dívida",
	description: "Descrição",
	destinationAccount: "Conta de destino",
	installments: "Parcelas",
	recurrence: "Periodicidade",
	tags: "Tags",
};

export const aiEntryKindLabels: Record<AiEntryKind, string> = {
	CARD_PURCHASE: "compra no cartão",
	EXPENSE: "despesa",
	INCOME: "receita",
	RECURRENCE: "recorrência",
	TRANSFER: "transferência",
};

export type AiEntrySlot = "account" | "card" | "destinationAccount" | `debtPerson:${number}`;

export interface AiEntryCandidate {
	id: string;
	name: string;
}

/** A name the server could not pin to exactly one record; the user must choose (or fill it in). */
export interface AiPendingTarget {
	candidates: AiEntryCandidate[];
	slot: AiEntrySlot;
	status: "AMBIGUOUS" | "UNRESOLVED";
	text: string;
}

export interface AiEntryValues {
	accountId: null | string;
	amount: string;
	/** CreditCard id (not the FinancialAccount id), when the card resolved. */
	creditCardId: null | string;
	currency: null | string;
	date: string;
	debtSplit: DebtSplitInput | null;
	description: string;
	destinationAccountId: null | string;
	/** Fields the AI actually provided, for the `AiSuggestionBadge` summary. */
	filled: AiEntryField[];
	installments: null | number;
	kind: AiEntryKind;
	pending: AiPendingTarget[];
	recurrence: AiEntryDraft["recurrence"];
	tags: string[];
}

function resolveTarget(
	slot: AiEntrySlot,
	target: AiEntryTarget | null | undefined,
	pending: AiPendingTarget[],
): AiEntryTarget | null {
	if (!target) return null;
	if (target.status === "RESOLVED" && target.id) return target;
	pending.push({
		candidates: target.status === "AMBIGUOUS" ? target.candidates : [],
		slot,
		status: target.status === "AMBIGUOUS" ? "AMBIGUOUS" : "UNRESOLVED",
		text: target.text,
	});
	return null;
}

function buildDebtSplit(
	split: NonNullable<AiEntryDraft["debtSplit"]>,
	pending: AiPendingTarget[],
): DebtSplitInput {
	const participants = split.participants.map((participant, index) => ({
		debtPersonId: resolveTarget(`debtPerson:${index}`, participant.person, pending)?.id ?? "",
		participant,
	}));
	if (split.method === "PERCENTAGES")
		return {
			mode: "PERCENTAGE",
			ownerIncluded: split.ownerIncluded ?? false,
			participants: participants.map(({ debtPersonId, participant }) => ({
				debtPersonId,
				percentage: participant.percentage ?? 0,
			})),
		};
	if (split.method === "FIXED_AMOUNTS")
		return {
			mode: "FIXED",
			ownerIncluded: split.ownerIncluded ?? false,
			participants: participants.map(({ debtPersonId, participant }) => ({
				debtPersonId,
				fixedAmount: Number(participant.amount ?? 0) || 0,
			})),
		};
	return {
		mode: "SHARES",
		ownerShares: split.ownerIncluded ? 1 : null,
		participants: participants.map(({ debtPersonId, participant }) => ({
			debtPersonId,
			shares: participant.shares ?? 1,
		})),
	};
}

/** Pure draft -> form values mapping. Never persists anything; unresolved names stay in `pending`. */
export function mapAiEntryDraft(draft: AiEntryDraft): AiEntryValues {
	const pending: AiPendingTarget[] = [];
	const account = resolveTarget("account", draft.account, pending);
	const destination = resolveTarget("destinationAccount", draft.destinationAccount, pending);
	const card = resolveTarget("card", draft.card, pending);
	const debtSplit = draft.debtSplit ? buildDebtSplit(draft.debtSplit, pending) : null;
	const filled: AiEntryField[] = [];
	const mark = (condition: boolean, field: AiEntryField) => {
		if (condition) filled.push(field);
	};
	mark(draft.description.trim() !== "", "description");
	mark(draft.amount.trim() !== "", "amount");
	mark(draft.currency !== null, "currency");
	mark(draft.date !== "", "date");
	mark(draft.installments !== null, "installments");
	mark(draft.tags.length > 0, "tags");
	mark(account !== null, "account");
	mark(destination !== null, "destinationAccount");
	mark(card !== null, "card");
	mark(draft.recurrence !== null, "recurrence");
	mark(debtSplit !== null, "debtSplit");
	return {
		accountId: account?.id ?? null,
		amount: draft.amount.trim(),
		creditCardId: card?.creditCardId ?? null,
		currency: draft.currency,
		date: draft.date,
		debtSplit,
		description: draft.description.trim(),
		destinationAccountId: destination?.id ?? null,
		filled,
		installments: draft.installments,
		kind: draft.kind,
		pending,
		recurrence: draft.recurrence,
		tags: draft.tags,
	};
}

/** Fills one participant's person after the user picked a candidate for `debtPerson:<index>`. */
export function setDebtParticipant(
	split: DebtSplitInput,
	index: number,
	debtPersonId: string,
): DebtSplitInput {
	return {
		...split,
		participants: split.participants.map((participant, position) =>
			position === index ? { ...participant, debtPersonId } : participant,
		),
	} as DebtSplitInput;
}

export function debtPersonIndex(slot: AiEntrySlot): null | number {
	return slot.startsWith("debtPerson:") ? Number(slot.slice("debtPerson:".length)) : null;
}

const aiErrorMessages: Record<string, string> = {
	AI_CONSENT_REQUIRED: "Ative a assistência por IA em Configurações para usar este recurso.",
	AI_INVALID_OUTPUT: "A IA não conseguiu interpretar o texto. Tente descrever de outra forma.",
	AI_QUOTA_EXCEEDED: "Você atingiu o limite diário de uso da IA. Tente novamente amanhã.",
	AI_UNAVAILABLE: "A assistência por IA está indisponível no momento. Tente novamente mais tarde.",
};

export const aiGenericErrorMessage = "Não foi possível interpretar o texto com a IA. Tente novamente.";

/** Translates a stable AI error code into pt-BR; the raw code or server text is never shown. */
export function translateAiError(error: unknown): string {
	const candidates: unknown[] = [error instanceof Error ? error.message : error];
	if (typeof error === "object" && error !== null && "data" in error) {
		const data = (error as { data?: unknown }).data;
		if (typeof data === "object" && data !== null && "error" in data) candidates.push(data.error);
	}
	for (const candidate of candidates) {
		if (typeof candidate !== "string") continue;
		const code = Object.keys(aiErrorMessages).find(key => candidate.includes(key));
		if (code) return aiErrorMessages[code];
		// The shared HTTP client replaces every 429 body with a generic message; the only 429 here is the daily quota.
		if (candidate.startsWith("Muitas solicitações")) return aiErrorMessages.AI_QUOTA_EXCEEDED;
		if (candidate.startsWith("Servidor indisponível"))
			return "Não foi possível falar com o servidor. Verifique sua conexão.";
	}
	return aiGenericErrorMessage;
}
