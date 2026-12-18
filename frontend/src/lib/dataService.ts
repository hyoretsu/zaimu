import { accountShortfalls as accountShortfallsFor } from "@zaimu/finance/account-shortfall";
import { comparisonIntervals } from "@zaimu/finance/comparison-periods";
import {
	addAnticipatedBookRefund,
	addBookRefund,
	anticipateBookInstallments,
	bookPurchase,
	bookRefinancingLinks,
	changeBookCalendar,
	type CreditBook,
	creditBookConsumption,
	creditBookEntries,
	creditBookRewards,
	type CreditBookView,
	ensureBookStatement,
	moneyCents,
	newBookPurchase,
	refinanceBookPurchase,
	refundDebtAmounts,
	refundPaymentPlacement,
	removeBookPurchase,
	removeBookRefund,
	replayCreditBook,
	resizePurchaseCashback,
	resolveBookInstallment,
	setBookPurchaseStatement,
	setBookStatementAmount,
	updateBookPurchaseDate,
	updateBookRefund,
	updateBookStatementDates,
} from "@zaimu/finance/credit-book";
import {
	normalizeCardCalendar,
	paymentStatement,
	recalculateStatementDueDate,
	statementCutoffAfter,
} from "@zaimu/finance/credit-card";
import { assertImportedPurchaseEdit, distributePurchaseCents } from "@zaimu/finance/credit-purchase";
import { countryCurrency } from "@zaimu/finance/currency-preference";
import { dashboardCardForecasts, isCashFlowRecurrence } from "@zaimu/finance/dashboard-forecasts";
import { cardRuleValues } from "@zaimu/finance/institution-card-rules";
import { loanAccountAmounts, loanInstallments } from "@zaimu/finance/loan";
import { loanContractSummary } from "@zaimu/finance/loan-contract";
import {
	convertFixedSplitAtDate,
	currencyScale,
	isCryptoAsset,
	roundMoney,
	toMinorUnits,
} from "@zaimu/finance/money";
import { pendingStatementPayments } from "@zaimu/finance/payment-suggestions";
import { trimHistoricalYieldSettings } from "@zaimu/finance/projected-yield";
import {
	nextRecurrenceDate,
	recurrenceNeedsConfiguration,
	shiftRecurrenceDate,
} from "@zaimu/finance/recurrence";
import { listedRecurrenceStatements } from "@zaimu/finance/recurrence-projection";
import { transactionPageDates } from "@zaimu/finance/transaction-page-dates";
import {
	deleteBalanceAdjustmentsById,
	deleteCreditCardImportsById,
	deleteCreditCardImportsByIdItemsByItemId,
	deleteCreditCardsByIdPurchasesByPurchaseId,
	deleteDebtsEventsByEventId,
	deleteDebtsPeopleById,
	deleteFinancialAccountsById,
	deleteFinancialAccountYieldsById,
	deleteFinancialInstitutionsById,
	deleteLoansById,
	deleteTransactionImportsById,
	deleteTransactionsById,
	getBalanceAdjustments,
	getCreditCardImports,
	getCreditCardImportsByIdRefundSources,
	getCreditCards,
	getCreditCardsByIdBook,
	getCreditCardsByIdPurchasesByPurchaseId,
	getCreditCardsByIdRefundReviews,
	getCreditCardsByIdStatementsByStatementId,
	getCreditCardsPaymentSuggestions,
	getCreditCardsStatementOwnerByStatementId,
	getCryptoNetworks,
	getDebts,
	getDebtsInvitations,
	getFinancialAccounts,
	getFinancialAccountsById,
	getFinancialAccountsOptions,
	getFinancialInstitutions,
	getFinancialInstitutionsByIdProfiles,
	getLoans,
	getLoansByIdEarlyPayoff,
	getTransactionImports,
	getTransactionsById,
	getTransactionsTransferSuggestions,
	patchBalanceAdjustmentsById,
	patchCreditCardImportsByIdItemsByItemId,
	patchCreditCardImportsByIdItemsByItemIdRefundReview,
	patchCreditCardsByIdPurchasesByPurchaseId,
	patchCreditCardsByIdPurchasesByPurchaseIdRefundsByRefundId,
	patchCreditCardsByIdStatementCutoff,
	patchCreditCardsByIdStatementsByStatementId,
	patchCreditCardsByIdStatementsByStatementIdAmount,
	patchDebtsEventsByEventId,
	patchDebtsPeopleById,
	patchFinancialAccountsById,
	patchFinancialAccountYieldsById,
	patchTransactionImportsByIdItemsByItemId,
	patchTransactionsById,
	postBalanceAdjustments,
	postCreditCardImportsByIdApprove,
	postCreditCardImportsByIdItemsByItemIdApprove,
	postCreditCardImportsByIdItemsByItemIdApproveRefund,
	postCreditCardImportsByIdItemsByItemIdReconcile,
	postCreditCardImportsParsed,
	postCreditCardsByIdPayments,
	postCreditCardsByIdPaymentSuggestionsConfirm,
	postCreditCardsByIdPurchases,
	postCreditCardsByIdPurchasesByPurchaseIdAnticipate,
	postCreditCardsByIdPurchasesByPurchaseIdAssociateFee,
	postCreditCardsByIdPurchasesByPurchaseIdRefinance,
	postCreditCardsByIdPurchasesByPurchaseIdRefunds,
	postCreditCardsByIdRefundReviewsByReviewIdApprove,
	postDebtsEvents,
	postDebtsInvitationsByIdAccept,
	postDebtsInvitationsByIdDecline,
	postDebtsPeople,
	postDebtsPeopleByIdInvite,
	postFinancialAccounts,
	postFinancialAccountYields,
	postFinancialInstitutionsByIdPolicies,
	postLoans,
	postLoansByIdAdvance,
	postLoansByIdPaymentsByInstallmentNumberPay,
	postStores,
	postSync,
	postTransactionImports,
	postTransactionImportsByIdApprove,
	postTransactionImportsByIdDaysByDateApprove,
	postTransactionImportsByIdItemsByItemIdApprove,
	postTransactionImportsByIdItemsByItemIdReconcile,
	postTransactionImportsByIdItemsByItemIdTransferSuggestionsByCounterpartItemIdAccept,
	postTransactionImportsByIdItemsByItemIdTransferSuggestionsByCounterpartItemIdReject,
	postTransactions,
	postTransactionsByIdTransferSuggestionsByCounterpartIdAccept,
	postTransactionsByIdTransferSuggestionsByCounterpartIdReject,
	postUpgradesDebtOrigins,
	postUpgradesRecurrenceIds,
	putCreditCardsByIdPayer,
	putFinancialAccountsDefaultCard,
	putFinancialAccountsPrimary,
} from "@/lib/api";
import { showToast } from "@/stores";
import { useAuthStore } from "@/stores/auth";
import { useCurrencyStore } from "@/stores/currency";
import {
	assetBalance,
	assetKey,
	fiatAccountBalance,
	fiatAssets,
	groupAccountAssets,
	normalizeAccountAssets,
	primaryCurrency,
} from "./account-assets";
import {
	deleteRecurringById,
	getCreditCardImportsById,
	getCreditCardsByIdStatements,
	getDashboard,
	getDashboardComparison,
	getDebtsInvitationsByIdPreview,
	getDebtsOwnersByOwnerIdLedger,
	getDebtsOwnersByOwnerIdPeopleByIdEvents,
	getDebtsPeopleByIdEvents,
	getFinancialAccountYields,
	getLoansByIdNextPayment,
	getLoansByIdPayments,
	getRecurring,
	getRecurringById,
	getRecurringByIdHistory,
	getStores,
	getTags,
	getTransactionImportsBatchByBatchId,
	getTransactionImportsById,
	getTransactions,
	patchRecurringById,
	postRecurring,
	postRecurringByIdAdvance,
	postRecurringByIdReplay,
	postTransactionImportsBatch,
} from "./api";
import type {
	CreditCard,
	CreditCardImport,
	CreditCardImportCreateResult,
	CreditCardImportItem,
	CreditCardImportItemsChange,
	CreditCardImportSummary,
	CreditCardStatement,
	CreditCardStatementDetail,
	CreditCardStatementPage,
	CreditPurchase,
	CreditPurchaseEditDetails,
	Dashboard,
	DashboardPeriod,
	DebtEvent,
	DebtInvitation,
	DebtInvitationPreview,
	DebtLedger,
	DebtPerson,
	DebtSplit,
	DebtSplitInput,
	FinancialAccount,
	FinancialAccountYield,
	FinancialAccountYieldHoliday,
	FinancialInstitution,
	GetCryptoNetworksResponse,
	Loan,
	LoanPayment,
	LoanPaymentPage,
	Store,
	StorePage,
	TagPage,
	Transaction,
	TransactionImport,
	TransactionImportApproval,
	TransactionImportCreateResult,
	TransactionImportItem,
	TransactionImportItems,
	TransactionImportSummary,
} from "./api";
import { ConnectivityError } from "./api/client-api";
import { dataShares } from "./api/data-shares";
import { type ImportProgress, resumeImportBatch, waitForImportBatch } from "./api/import-job-progress";
import { loanContractsApi } from "./api/loan-contracts";
import type { BalanceAdjustment, BalanceAdjustmentInput } from "./balance-adjustment";
import { guestCashbackSnapshot } from "./cashback-snapshot";
import { type CatalogPageOptions, localCatalogPage, localTagPage } from "./catalog-pagination";
import { assertOwnerOnline, withoutGuestOwner } from "./create-owner";
import { calculateCreditCardLimit, getCurrentCreditCardStatement } from "./credit-card";
import { activeCurrency } from "./currency-context";
import { convertLocalMoney, guestRate } from "./currency-conversion";
import type { DashboardComparisonParameters } from "./dashboard-comparison";
import { GuestConversionUnavailable } from "./dashboard-currency-context";
import { getCurrentLocalTime, getLocalDateKey } from "./date";
import { calculateDebtSplit, debtSplitToInput } from "./debt-split";
import {
	calculateFinancialAccountBalances,
	calculateFinancialAccountYieldEntries,
	type FinancialAccountYieldEntry,
	getFinancialAccountOptionLabel,
} from "./financial-account";
import {
	getFinancialInstitutions as getLocalFinancialInstitutions,
	normalizeInstitutionName,
} from "./financial-institution";
import { resolveGuestTransactionMoneySides as resolveTransactionMoneySides } from "./guest-transaction-money";
import { guestTransactionPage } from "./guest-transaction-page";
/**
 * Data Service - Abstracts local vs remote data operations
 *
 * When in guest mode: All operations use IndexedDB
 * When authenticated: Operations use backend API with local caching
 */
import { requestResult } from "./idb";
import { localAccountCardRules, localRuleRewardAccount } from "./institution-card-rules";
import { loanAccountMovements } from "./loan-account-movements";
import { localCursorPage } from "./local-cursor-page";
import {
	acknowledgeCreditBookSync,
	acknowledgeDebtEventSync,
	acknowledgeMonthlyBudgetSync,
	acknowledgeRecurrenceSync,
	advanceLocalLoanInstallments,
	clearAllLocalData,
	confirmLocalSuggestedPayment,
	createLocalDebtOrigins,
	createLocalLoanWithPayments,
	getByRecurrenceId,
	initLocalDb,
	localAccounts,
	localCreditBooks,
	localCreditCards,
	localCreditCardStatements,
	localCreditRefundReviews,
	localDebtEvents,
	localDebtPeople,
	localLoanPayments,
	localLoans,
	localMeta,
	localMonthlyBudgets,
	localRecurrenceOccurrences,
	localRecurrences,
	localStores,
	localTransactions,
	mutateLocalBalanceAdjustment,
	mutateLocalCreditBook,
	payLocalLoanInstallment,
	readLocalCreditBook,
	saveLocalAccountDefaults,
	setLocalDefaultCard,
	setLocalPrimaryAccount,
	toPurchasePresentation,
	transferLocalCreditBookPurchase,
} from "./localStorage";
import { getCurrentCacheIdentity } from "./query-cache";
import { projectGuestRecurrenceCreditBook } from "./recurrence-credit-projection";
import { createRecurrenceService } from "./recurrence-service";
import { importParsedCreditCardStatements } from "./statement-parsing/import-parsed-statements";
import { parseStatementPdf } from "./statement-parsing/parse-statement-pdf";
import { normalizeTag, validateTags } from "./tags";
import { getTransactionSearchText, normalizeTransactionSearch } from "./transaction-search";
import { sortTransactionsByMostRecent } from "./transaction-sort";
import { prepareUploadFile } from "./upload-file";
import { cachedYieldCalendar } from "./yield-calendar";

/** What an approval or discard left of the reviewed import. */
export type CreditCardImportReviewProgress = Awaited<
	ReturnType<typeof deleteCreditCardImportsByIdItemsByItemId>
>["data"];
export type CreditCardImportApproval = Awaited<ReturnType<typeof postCreditCardImportsByIdApprove>>["data"];
/** `correlationId` is sent as `x-correlation-id`, so the client can recognize the server's echo of the write. */
export interface ImportReviewRequestOptions {
	correlationId?: string;
}
const correlationHeaders = (options?: ImportReviewRequestOptions) =>
	options?.correlationId ? { "x-correlation-id": options.correlationId } : undefined;

export type FinancialAccountYieldPage = Omit<
	Awaited<ReturnType<typeof getFinancialAccountYields>>["data"],
	"accountNames" | "items"
> & { accountNames?: Record<string, string>; items: FinancialAccountYield[] };
export type DebtEventPage = Omit<Awaited<ReturnType<typeof getDebtsPeopleByIdEvents>>["data"], "items"> & {
	items: DebtEvent[];
};

function getEvenlyDistributedInstallmentAmounts(totalAmount: number, installments: number) {
	const totalInCents = Math.round(totalAmount * 100);
	const amountInCents = Math.floor(totalInCents / installments);
	const remainderInCents = totalInCents % installments;
	return Array.from(
		{ length: installments },
		(_, index) => (amountInCents + (index < remainderInCents ? 1 : 0)) / 100,
	);
}

/** Distinct tag texts used by the local (own) records; tags have no table of their own. */
async function localTagTexts(): Promise<string[]> {
	const [transactions, books, recurrences] = await Promise.all([
		localTransactions.getAll(),
		localCreditBooks.getAll(),
		localRecurrences.getAll(),
	]);
	return [
		...transactions.flatMap(row => row.data.tags ?? []),
		...books.flatMap(row => row.data.purchases.flatMap(purchase => purchase.tags)),
		...recurrences.flatMap(row => row.data.tags ?? []),
	];
}

async function hydrateLocalDebtSplit(
	amount: number,
	input?: DebtSplitInput | null,
	currency = "BRL",
): Promise<DebtSplit | null | undefined> {
	if (input === undefined) return undefined;
	if (input === null) return null;
	const calculated = calculateDebtSplit(amount, input, currency);
	if (!calculated) throw new Error("O rateio da dívida não fecha com o valor total.");
	const people = await localDebtPeople.getAll();
	const names = new Map(people.map(person => [person.data.id, person.data.name]));
	return {
		...calculated,
		currency,
		participants: calculated.participants.map(participant => ({
			...participant,
			debtPersonName: names.get(participant.debtPersonId) ?? "Pessoa",
		})),
	} as DebtSplit;
}

export type FinancialAccountDraft = Omit<
	FinancialAccount,
	| "assets"
	| "yieldCurrency"
	| "createdAt"
	| "creditCard"
	| "id"
	| "institution"
	| "rewardsAccount"
	| "updatedAt"
	| "userId"
> & {
	assets?: import("./account-assets").AccountAsset[];
	yieldCurrency?: string | null;
	creditCard?: Pick<
		CreditCard,
		| "paymentAccountId"
		| "paymentSuggestionsEnabled"
		| "cashbackAccountId"
		| "cashbackRate"
		| "cashbackYieldPeriod"
		| "cashbackYieldReferencePercentage"
		| "cashbackYieldReferenceRate"
		| "creditLimit"
		| "calendarHistory"
		| "dueDay"
		| "restrictedStoreId"
		| "securityDeposit"
		| "statementDay"
		| "workingDueDate"
	> & {
		calendarTransition?: import("@zaimu/finance/credit-card").CardCalendarPeriod;
		cardNetwork?: import("@zaimu/finance/card-identity").CardNetwork | null;
		lastFourDigits?: string | null;
		cashbackRewards?: {
			conversionAmount?: number;
			conversionPoints?: number;
			kind: "CASHBACK" | "POINTS";
		};
	};
	institutionName?: string;
	rewardsAccount?: Pick<
		NonNullable<FinancialAccount["rewardsAccount"]>,
		"conversionAmount" | "conversionPoints" | "initialBalance" | "kind"
	>;
};

export interface FinancialAccountUpdateDraft {
	assets?: import("./account-assets").AccountAsset[];
	institutionId?: string;
	countryCode?: string;
	yieldCurrency?: string | null;
	isPrimary?: boolean;
	isDefaultCard?: boolean;
	isDefaultForStatements?: boolean;
	isHidden?: boolean;
	creditCard?: FinancialAccountDraft["creditCard"];
	institutionName?: string;
	branchCode?: string | null;
	accountNumber?: string | null;
	name?: string | null;
	recalculateCurrentDay?: boolean;
	rewardsAccount?: FinancialAccountDraft["rewardsAccount"];
	yieldPeriod?: FinancialAccount["yieldPeriod"];
	yieldFixedRate?: FinancialAccount["yieldFixedRate"];
	yieldReferencePercentage?: FinancialAccount["yieldReferencePercentage"];
	yieldReferenceType?: FinancialAccount["yieldReferenceType"];
	yieldTaxIds?: string[] | null;
	yieldTaxMode?: FinancialAccount["yieldTaxMode"];
	yieldTaxModes?: FinancialAccount["yieldTaxModes"];
	yieldTaxRate?: FinancialAccount["yieldTaxRate"];
}

// Check if we're in guest mode or authenticated
function isGuestMode(): boolean {
	const state = useAuthStore.getState();
	return state.isGuestMode;
}

function getUserId(): string {
	const state = useAuthStore.getState();
	return state.user?.id || state.guestId;
}

function isConnectivityError(error: unknown): boolean {
	return error instanceof ConnectivityError;
}

function cacheRemoteData(operation: Promise<unknown>): void {
	void operation.catch(() => undefined);
}

function fiatAmount(value: string | number, currency: string): number {
	if (isCryptoAsset(currency)) throw new Error("Operação exige moeda fiduciária");
	const amount = Number(value);
	if (!Number.isFinite(amount)) throw new Error("Valor monetário inválido");
	return amount;
}

// ============== ACCOUNTS ==============
async function withGuestCardPayments(cardId: string, _statements: CreditCardStatement[]) {
	const book = await readLocalCreditBook(cardId);
	return replayCreditBook(book).statements.map(statement => ({
		...statement,
		totalAmount: Number(statement.totalAmount) + statement.chargesAmount,
	}));
}

const recurrenceService = createRecurrenceService({
	getUserId,
	hydrateLocalDebtSplit,
	isGuestMode,
	remote: {
		deleteRecurringById,
		getRecurring,
		getRecurringById,
		getRecurringByIdHistory,
		patchRecurringById,
		postRecurring,
		postRecurringByIdAdvance,
		postRecurringByIdReplay,
	},
});

/** Tags other people's accounts and cards with the user's private nickname, which labels show instead of the name. */
async function withAccountNicknames<T extends { access?: string; ownerId?: string }>(
	rows: T[],
	accountIdOf: (row: T) => string,
): Promise<(T & { nickname?: string })[]> {
	if (!rows.some(row => row.ownerId && row.access && row.access !== "OWNER")) return rows;
	const nicknames = new Map(
		(await dataShares.nicknames().catch(() => [])).flatMap(item =>
			item.nickname ? [[item.financialAccountId, item.nickname] as const] : [],
		),
	);
	return rows.map(row => {
		const nickname = nicknames.get(accountIdOf(row));
		return nickname && row.ownerId && row.access !== "OWNER" ? { ...row, nickname } : row;
	});
}

export const dataService = {
	accounts: {
		async create(draft: FinancialAccountDraft): Promise<FinancialAccount> {
			const userId = getUserId();
			const data = withoutGuestOwner(draft);
			if (isGuestMode() || !navigator.onLine) {
				assertOwnerOnline(data.ownerId);
				const cachedInstitutions = await dataService.financialInstitutions.getAll();
				const selectedInstitution = data.institutionId
					? cachedInstitutions.find(item => item.id === data.institutionId)
					: undefined;
				if (!isGuestMode() && data.institutionId && selectedInstitution?.status !== "APPROVED")
					throw new Error("Selecione uma instituição aprovada disponível offline");
				if (!isGuestMode() && data.institutionName && !selectedInstitution)
					throw new Error("Novas propostas institucionais exigem conexão");
				const { creditCard, institutionName, rewardsAccount, ...accountData } = data;
				let institution: FinancialInstitution | null = selectedInstitution ?? null;
				const normalizedInstitutionName = normalizeInstitutionName(institutionName ?? "");
				if (normalizedInstitutionName && !institution) {
					const storedAccounts = await localAccounts.getAll();
					institution =
						storedAccounts
							.map(item => item.data.institution)
							.find(
								item =>
									item && normalizeInstitutionName(item.name) === normalizedInstitutionName,
							) ?? null;
					institution ??= {
						currency: activeCurrency(),
						id: crypto.randomUUID(),
						name: institutionName!.normalize("NFKC").trim().replace(/\s+/gu, " "),
					};
				}
				const now = new Date();
				let newAccount: FinancialAccount = {
					...accountData,
					assets: (data.assets ?? []).map(asset => ({
						...asset,
						balance: "0",
						networkId: asset.networkId ?? null,
					})),
					balanceAdjustments: (data.assets ?? [])
						.filter(asset => !/^0(?:\.0+)?$/.test(asset.balance))
						.map(asset => ({
							assetCode: asset.assetCode,
							balance: asset.balance,
							calculatedBalance: "0",
							createdAt: now.toISOString(),
							date: getLocalDateKey(now),
							financialAccountId: "",
							id: crypto.randomUUID(),
							name: data.name ?? null,
							networkId: asset.networkId ?? null,
						})),
					createdAt: now.toISOString(),
					id: crypto.randomUUID(),
					institution:
						institution && data.institutionAlias
							? { ...institution, canonicalName: institution.name, name: data.institutionAlias }
							: institution,
					institutionId: data.institutionId ?? institution?.id ?? null,
					updatedAt: now.toISOString(),
					userId,
					// Derived from the first fiat holding; the form value only covers cards and holding-less accounts.
					yieldCurrency:
						fiatAssets(data.assets)[0]?.assetCode ??
						(data.type === "CRYPTO"
							? null
							: data.yieldCurrency !== undefined
								? data.yieldCurrency
								: ((data.countryCode
										? countryCurrency(
												data.countryCode,
												useCurrencyStore.getState().currencies,
											)
										: null) ?? activeCurrency())),
					...(data.yieldPeriod && {
						yieldRateHistories: [
							{
								effectiveDate: getLocalDateKey(now),
								yieldFixedRate: data.yieldFixedRate,
								yieldPeriod: data.yieldPeriod,
								yieldReferencePercentage: data.yieldReferencePercentage,
								yieldReferenceType: data.yieldReferenceType,
								yieldTaxIds: data.yieldTaxIds,
								yieldTaxMode: data.yieldTaxMode,
								yieldTaxModes: data.yieldTaxModes,
								yieldTaxRate: data.yieldTaxRate,
							},
						],
					}),
				};
				newAccount.balanceAdjustments = newAccount.balanceAdjustments?.map(item => ({
					...item,
					financialAccountId: newAccount.id,
				}));
				if (data.type === "REWARDS" && rewardsAccount) {
					newAccount = {
						...newAccount,
						rewardsAccount: {
							...rewardsAccount,
							conversionAmount: rewardsAccount.conversionAmount ?? null,
							conversionPoints: rewardsAccount.conversionPoints ?? null,
							financialAccountId: newAccount.id,
							id: crypto.randomUUID(),
						},
					};
				}
				newAccount = await saveLocalAccountDefaults(newAccount, {
					create: true,
					isDefaultCard: data.isDefaultCard,
					isDefaultForStatements: data.isDefaultForStatements,
					isPrimary: data.isPrimary,
				});
				if (data.type === "CREDIT_CARD" && creditCard) {
					const rules = localAccountCardRules(newAccount);
					Object.assign(creditCard, cardRuleValues(rules), {
						cashbackAccountId: await localRuleRewardAccount(newAccount, rules),
						cashbackRewards: undefined,
					});
					const card = await dataService.creditCards.createFromAccount(newAccount, creditCard);
					newAccount = { ...newAccount, creditCard: card };
					await localAccounts.put(newAccount, newAccount.id);
				}
				return newAccount;
			}
			const account = await postFinancialAccounts({
				body: {
					...data,
					countryCode: data.countryCode ?? undefined,
					creditCard: data.creditCard
						? {
								...data.creditCard,
								cashbackAccountId: data.creditCard.cashbackAccountId ?? undefined,
								cashbackRate: data.creditCard.cashbackRate ?? undefined,
								securityDeposit: data.creditCard.securityDeposit ?? undefined,
							}
						: undefined,
					currency: data.yieldCurrency ?? undefined,
					rewardsAccount: data.rewardsAccount
						? {
								...data.rewardsAccount,
								conversionAmount: data.rewardsAccount.conversionAmount ?? undefined,
								conversionPoints: data.rewardsAccount.conversionPoints ?? undefined,
							}
						: undefined,
				},
			}).then(result => result.data);
			const normalized = normalizeAccountAssets(account);
			cacheRemoteData(localAccounts.put(normalized, normalized.id));
			return normalized;
		},

		async delete(id: string): Promise<void> {
			if (isGuestMode()) {
				await localAccounts.delete(id);
				for (const card of await localCreditCards.getAll())
					if (card.data.paymentAccountId === id)
						await localCreditCards.put({ ...card.data, paymentAccountId: null }, card.localId);
				return;
			}
			await deleteFinancialAccountsById({ path: { id } }).then(result => result.data);
			cacheRemoteData(localAccounts.delete(id));
		},
		async getAll(): Promise<FinancialAccount[]> {
			return (await dataService.accounts.getAllIncludingHidden()).filter(account => !account.isHidden);
		},

		async getAllIncludingHidden(): Promise<FinancialAccount[]> {
			if (isGuestMode()) {
				const [local, transactions, cashbackPurchases, holidays, yields, loanPayments] =
					await Promise.all([
						localAccounts.getAll(),
						localTransactions.getAll(),
						localCreditBooks.getAll(),
						Promise.resolve(cachedYieldCalendar()),
						localMeta.get("financial-account-yields"),
						localLoanPayments.getAll(),
					]);
				const accounts = calculateFinancialAccountBalances(
					local.map(item => item.data),
					[
						...transactions.map(item => item.data),
						...loanAccountMovements(loanPayments.map(row => row.data)),
					],
					cashbackPurchases.flatMap(item => creditBookRewards(item.data)),
					holidays as import("./yield-calendar").YieldCalendar,
					undefined,
					(yields as FinancialAccountYield[] | null) ?? [],
				);
				return accounts;
			}
			const owner = getCurrentCacheIdentity();
			if (!owner) throw new Error("Identidade local indisponível.");
			const accounts = await getFinancialAccounts({}).then(result =>
				result.data.map(account => normalizeAccountAssets(account)),
			);
			cacheRemoteData(
				localAccounts.replaceSnapshot(
					accounts.map(a => ({
						data: normalizeAccountAssets(a),
						localId: a.id,
						syncedAt: Date.now(),
					})),
					owner,
				),
			);
			return withAccountNicknames(accounts, account => account.id);
		},

		async getById(id: string): Promise<FinancialAccount | null> {
			if (isGuestMode()) {
				return (await this.getAll()).find(account => account.id === id) ?? null;
			}
			const owner = getCurrentCacheIdentity();
			if (!owner) throw new Error("Identidade local indisponível.");
			try {
				const account = await getFinancialAccountsById({ path: { id } }).then(result =>
					normalizeAccountAssets(result.data),
				);
				return (await withAccountNicknames([account], item => item.id))[0]!;
			} catch (error) {
				if (!isConnectivityError(error) || getCurrentCacheIdentity() !== owner) throw error;
				// Fallback to local cache
				const local = await localAccounts.getById(id, owner);
				return local?.data || null;
			}
		},
		async getOptions(type?: FinancialAccount["type"]): Promise<import("./api").FinancialAccountOption[]> {
			if (isGuestMode()) {
				return (await localAccounts.getAll())
					.filter(({ data }) => !type || data.type === type)
					.map(({ data }) => ({
						assets: data.assets.map(asset => ({ ...asset, networkId: asset.networkId ?? null })),
						currency: primaryCurrency(data) ?? "BRL",
						id: data.id,
						institution: data.institution ? { name: data.institution.name } : null,
						isHidden: data.isHidden ?? false,
						name: data.name,
						type: data.type,
						yieldCurrency: primaryCurrency(data) ?? "BRL",
					}));
			}
			return getFinancialAccountsOptions({ query: type ? { type } : undefined }).then(
				result => result.data,
			);
		},
		async setDefaultCard(financialAccountId: string | null) {
			if (isGuestMode()) return setLocalDefaultCard(financialAccountId);
			return putFinancialAccountsDefaultCard({ body: { financialAccountId } }).then(
				result => result.data,
			);
		},
		async setPrimary(financialAccountId: string | null) {
			if (isGuestMode()) return setLocalPrimaryAccount(financialAccountId);
			return putFinancialAccountsPrimary({ body: { financialAccountId } }).then(result => result.data);
		},

		async update(id: string, data: FinancialAccountUpdateDraft): Promise<FinancialAccount> {
			if (isGuestMode()) {
				const existing = await localAccounts.getById(id);
				if (!existing) throw new Error("FinancialAccount not found");

				if (
					existing.data.creditCard &&
					data.yieldCurrency !== undefined &&
					data.yieldCurrency !== existing.data.yieldCurrency
				) {
					const [transactions, books, recurrences, payments, yields, rewardCards] =
						await Promise.all([
							localTransactions.getAll(),
							localCreditBooks.getAll(),
							localRecurrences.getAll(),
							localLoanPayments.getAll(),
							localMeta.get("financial-account-yields"),
							localCreditCards.getAll(),
						]);
					const cardId = existing.data.creditCard?.id;
					const used =
						Boolean(
							existing.data.assets.some(asset => !/^0(?:\.0+)?$/.test(asset.balance)) ||
							existing.data.creditCard?.securityDeposit,
						) ||
						rewardCards.some(row => row.data.cashbackAccountId === id) ||
						books.some(row => row.data.purchases.some(p => p.cashbackAccountId === id)) ||
						transactions.some(
							row =>
								row.data.originFinancialAccountId === id ||
								row.data.destinationFinancialAccountId === id,
						) ||
						books.some(
							row =>
								row.data.card.id === cardId &&
								(row.data.purchases.length ||
									row.data.charges.length ||
									row.data.refunds.length ||
									row.data.statements.some(
										statement => statement.totalAmount || statement.paidAmount,
									)),
						) ||
						recurrences.some(
							row =>
								row.data.originFinancialAccountId === id ||
								row.data.destinationFinancialAccountId === id ||
								(cardId && row.data.creditCardId === cardId),
						) ||
						payments.some(row => row.data.financialAccountId === id) ||
						((yields as FinancialAccountYield[] | undefined) ?? []).some(
							row => row.financialAccountId === id,
						);
					if (used)
						throw new Error(
							"Conta possui histórico, saldo ou compromissos. Crie outro cadastro para usar outra moeda",
						);
				}
				const { institutionName, recalculateCurrentDay, ...accountData } = data;
				if (data.creditCard?.paymentAccountId) {
					const payer = await localAccounts.getById(data.creditCard.paymentAccountId);
					if (!payer || payer.data.isHidden || ["CREDIT_CARD", "REWARDS"].includes(payer.data.type))
						throw new Error("Conta pagadora indisponível");
				}
				let institution = existing.data.institution ?? null;
				if (institutionName !== undefined) {
					const normalizedName = normalizeInstitutionName(institutionName);
					institution = normalizedName
						? ((await localAccounts.getAll())
								.map(item => item.data.institution)
								.find(
									item => item && normalizeInstitutionName(item.name) === normalizedName,
								) ?? {
								id: crypto.randomUUID(),
								name: institutionName.normalize("NFKC").trim().replace(/\s+/gu, " "),
							})
						: null;
				}
				const yieldChanged =
					data.yieldPeriod !== undefined ||
					data.yieldFixedRate !== undefined ||
					data.yieldReferencePercentage !== undefined ||
					data.yieldReferenceType !== undefined ||
					data.yieldTaxIds !== undefined ||
					data.yieldTaxMode !== undefined ||
					data.yieldTaxModes !== undefined ||
					data.yieldTaxRate !== undefined;
				const effectiveDate = new Date();
				if (!recalculateCurrentDay) effectiveDate.setDate(effectiveDate.getDate() + 1);
				const effectiveDateKey = getLocalDateKey(effectiveDate);
				const nextYieldHistory = yieldChanged
					? [
							...(existing.data.yieldRateHistories ?? []).filter(
								history => history.effectiveDate.slice(0, 10) < effectiveDateKey,
							),
							{
								effectiveDate: effectiveDateKey,
								yieldFixedRate:
									data.yieldFixedRate === undefined
										? existing.data.yieldFixedRate
										: data.yieldFixedRate,
								yieldPeriod:
									data.yieldPeriod === undefined
										? existing.data.yieldPeriod
										: data.yieldPeriod,
								yieldReferencePercentage:
									data.yieldReferencePercentage === undefined
										? existing.data.yieldReferencePercentage
										: data.yieldReferencePercentage,
								yieldReferenceType:
									data.yieldReferenceType === undefined
										? existing.data.yieldReferenceType
										: data.yieldReferenceType,
								yieldTaxIds:
									data.yieldTaxIds === undefined
										? existing.data.yieldTaxIds
										: data.yieldTaxIds,
								yieldTaxMode:
									data.yieldTaxMode === undefined
										? existing.data.yieldTaxMode
										: data.yieldTaxMode,
								yieldTaxModes:
									data.yieldTaxModes === undefined
										? existing.data.yieldTaxModes
										: data.yieldTaxModes,
								yieldTaxRate:
									data.yieldTaxRate === undefined
										? existing.data.yieldTaxRate
										: data.yieldTaxRate,
							},
						]
					: existing.data.yieldRateHistories;
				let updated: FinancialAccount = {
					...existing.data,
					...accountData,
					creditCard:
						data.creditCard && existing.data.creditCard
							? { ...existing.data.creditCard, ...data.creditCard }
							: existing.data.creditCard,
					historicalYieldSettings: yieldChanged
						? trimHistoricalYieldSettings(existing.data.historicalYieldSettings, effectiveDateKey)
						: existing.data.historicalYieldSettings,
					institution,
					institutionId: institution?.id ?? null,
					rewardsAccount:
						data.rewardsAccount && existing.data.rewardsAccount
							? { ...existing.data.rewardsAccount, ...data.rewardsAccount }
							: existing.data.rewardsAccount,
					updatedAt: new Date().toISOString(),
					yieldRateHistories: nextYieldHistory,
				};
				if (data.assets) {
					const added = data.assets.filter(
						asset =>
							!existing.data.assets.some(
								previous =>
									assetKey(previous.assetCode, previous.networkId) ===
									assetKey(asset.assetCode, asset.networkId),
							),
					);
					updated.assets = [
						...existing.data.assets,
						...added.map(asset => ({
							...asset,
							balance: "0",
							networkId: asset.networkId ?? null,
						})),
					];
					if (!existing.data.creditCard)
						updated.yieldCurrency =
							existing.data.yieldCurrency ?? fiatAssets(updated.assets)[0]?.assetCode ?? null;
					updated.balanceAdjustments = [
						...(existing.data.balanceAdjustments ?? []),
						...added
							.filter(asset => !/^0(?:\.0+)?$/.test(asset.balance))
							.map(asset => ({
								assetCode: asset.assetCode,
								balance: asset.balance,
								calculatedBalance: "0",
								createdAt: new Date().toISOString(),
								date: getLocalDateKey(),
								financialAccountId: id,
								id: crypto.randomUUID(),
								name: updated.name,
								networkId: asset.networkId ?? null,
							})),
					];
				}
				if (!existing.data.creditCard && !data.assets)
					updated.yieldCurrency = existing.data.yieldCurrency;
				if (data.yieldCurrency && updated.creditCard)
					updated.creditCard = { ...updated.creditCard, currency: data.yieldCurrency };
				if (
					updated.creditCard &&
					data.creditCard &&
					existing.data.creditCard &&
					(updated.creditCard.dueDay !== existing.data.creditCard.dueDay ||
						updated.creditCard.statementDay !== existing.data.creditCard.statementDay) &&
					!data.creditCard.calendarTransition
				)
					throw new Error("Informe a vigência e as datas da transição");
				updated = await saveLocalAccountDefaults(updated, {
					isDefaultCard: data.isDefaultCard,
					isDefaultForStatements: data.isDefaultForStatements,
					isPrimary: data.isPrimary,
				});
				if (updated.creditCard && (data.creditCard || data.yieldCurrency)) {
					const card = updated.creditCard;
					await localCreditCards.put(card, card.id);
					if (
						card.dueDay !== existing.data.creditCard?.dueDay ||
						card.statementDay !== existing.data.creditCard?.statementDay ||
						card.workingDueDate !== existing.data.creditCard?.workingDueDate
					)
						await mutateLocalCreditBook(card.id, book => {
							if (data.creditCard?.calendarTransition) {
								changeBookCalendar(
									book,
									existing.data.creditCard!,
									data.creditCard.calendarTransition,
								);
								return;
							}
							for (const statement of book.statements)
								statement.dueDate = recalculateStatementDueDate(
									book.card,
									statement.statementDate,
									statement.dueDate,
									normalizeCardCalendar(existing.data.creditCard!),
								);
						});
				}
				if (updated.creditCard)
					updated.creditCard =
						(await localCreditCards.getById(updated.creditCard.id))?.data ?? updated.creditCard;
				if (yieldChanged && recalculateCurrentDay) {
					const yields =
						((await localMeta.get("financial-account-yields")) as
							FinancialAccountYield[] | null) ?? [];
					await localMeta.set(
						"financial-account-yields",
						yields.filter(
							yieldEntry =>
								yieldEntry.financialAccountId !== id ||
								yieldEntry.kind !== "AUTOMATIC" ||
								yieldEntry.date.slice(0, 10) !== effectiveDateKey,
						),
					);
				}
				return updated;
			}
			const account = await patchFinancialAccountsById({
				body: {
					...data,
					creditCard: data.creditCard
						? {
								...data.creditCard,
								cashbackAccountId: data.creditCard.cashbackAccountId ?? undefined,
								cashbackRate: data.creditCard.cashbackRate ?? undefined,
								securityDeposit: data.creditCard.securityDeposit ?? undefined,
							}
						: undefined,
					currency: data.yieldCurrency ?? undefined,
				},
				path: { id },
			}).then(result => result.data);
			const normalized = normalizeAccountAssets(account);
			cacheRemoteData(localAccounts.put(normalized, normalized.id));
			return normalized;
		},
	},

	accountYieldHolidays: {
		async create(_date: string): Promise<FinancialAccountYieldHoliday> {
			throw new Error("Feriados são gerenciados por administradores");
		},
		async delete(_id: string): Promise<void> {
			throw new Error("Feriados são gerenciados por administradores");
		},
		async getAll(): Promise<FinancialAccountYieldHoliday[]> {
			return cachedYieldCalendar().holidays.map(({ countryCode, date }) => ({
				date,
				id: `${countryCode}:${date}`,
			}));
		},
	},
	accountYields: {
		async create(data: {
			amount: number;
			date: string;
			financialAccountId: string;
			isHidden?: boolean;
			time?: string | null;
		}): Promise<FinancialAccountYield> {
			if (!isGuestMode()) {
				return postFinancialAccountYields({ body: { ...data, kind: "MANUAL" } }).then(
					result => result.data,
				);
			}
			const yields =
				((await localMeta.get("financial-account-yields")) as FinancialAccountYield[] | null) ?? [];
			const existing = yields.find(
				yieldEntry =>
					yieldEntry.financialAccountId === data.financialAccountId &&
					yieldEntry.date.slice(0, 10) === data.date,
			);
			const created: FinancialAccountYield = {
				amount: data.amount,
				date: data.date,
				financialAccountId: data.financialAccountId,
				id: existing?.id ?? crypto.randomUUID(),
				isExcluded: false,
				isHidden: data.isHidden ?? false,
				kind: "MANUAL",
				time: data.time ?? null,
			};
			await localMeta.set("financial-account-yields", [
				...yields.filter(
					yieldEntry =>
						yieldEntry.financialAccountId !== data.financialAccountId ||
						yieldEntry.date.slice(0, 10) !== data.date,
				),
				created,
			]);
			return created;
		},
		async delete(id: string): Promise<void> {
			if (!isGuestMode()) {
				await deleteFinancialAccountYieldsById({ path: { id } }).then(result => result.data);
				return;
			}
			const yields =
				((await localMeta.get("financial-account-yields")) as FinancialAccountYield[] | null) ?? [];
			await localMeta.set(
				"financial-account-yields",
				yields.filter(yieldEntry => yieldEntry.id !== id),
			);
		},
		async getDisplayPage(
			financialAccountId?: string,
			cursor?: string,
			filters: { startDate?: string; endDate?: string; visibility?: "hidden" | "visible" } = {},
		): Promise<{
			items: FinancialAccountYieldEntry[];
			hasMore: boolean;
			nextCursor: string | null;
			accountNames: Array<readonly [string, string]>;
		}> {
			if (financialAccountId) {
				const account = await dataService.accounts.getById(financialAccountId);
				if (account?.type === "CREDIT_CARD" || account?.type === "CRYPTO")
					return { accountNames: [], hasMore: false, items: [], nextCursor: null };
			}
			if (!isGuestMode()) {
				const page = await dataService.accountYields.getPage(financialAccountId, cursor, 100, {
					...filters,
					positiveOnly: true,
				});
				return {
					...page,
					accountNames: Object.entries(page.accountNames ?? {}),
					items: page.items.map(row => ({
						...row,
						amount: row.amount ?? 0,
						date: row.date.slice(0, 10),
					})),
				};
			}
			const [accounts, transactions, holidays, yields, loanPayments] = await Promise.all([
				dataService.accounts.getAll(),
				dataService.transactions.getAll(),
				Promise.resolve(cachedYieldCalendar()),
				localMeta.get("financial-account-yields"),
				localLoanPayments.getAll(),
			]);
			const entries = accounts
				.filter(account => !financialAccountId || account.id === financialAccountId)
				.flatMap(account =>
					calculateFinancialAccountYieldEntries(
						account,
						[
							...transactions.filter(row => row.source !== "CREDIT_CARD"),
							...loanAccountMovements(loanPayments.map(row => row.data)),
						],
						holidays,
						undefined,
						((yields ?? []) as FinancialAccountYield[]).filter(
							row => row.financialAccountId === account.id,
						),
					),
				)
				.filter(
					row =>
						(!filters.startDate || row.date >= filters.startDate) &&
						(!filters.endDate || row.date <= filters.endDate) &&
						(!filters.visibility || Boolean(row.isHidden) === (filters.visibility === "hidden")),
				)
				.toSorted(
					(a, b) =>
						b.date.localeCompare(a.date) ||
						b.kind.localeCompare(a.kind) ||
						b.id.localeCompare(a.id),
				);
			const page = localCursorPage(
				entries,
				getUserId(),
				{ domain: "yield-display", filters, financialAccountId },
				row => [row.date, row.kind, row.id],
				{ cursor, limit: 100 },
			);
			const balancesByDate = new Map(
				[...new Set(page.items.map(entry => entry.date))].map(date => [
					date,
					calculateFinancialAccountBalances(
						accounts,
						[
							...transactions.filter(row => row.source !== "CREDIT_CARD"),
							...loanAccountMovements(loanPayments.map(row => row.data)),
						],
						[],
						holidays,
						new Date(`${date}T12:00:00`),
						(yields ?? []) as FinancialAccountYield[],
					),
				]),
			);
			return {
				...page,
				accountNames: accounts.map(
					account => [account.id, getFinancialAccountOptionLabel(account)] as const,
				),
				items: page.items.map(entry => ({
					...entry,
					endingBalance: (() => {
						const account = balancesByDate
							.get(entry.date)
							?.find(account => account.id === entry.financialAccountId);
						return account ? fiatAccountBalance(account) : undefined;
					})(),
				})),
			};
		},
		async getPage(
			financialAccountId?: string,
			cursor?: null | string,
			limit = 100,
			filters: {
				startDate?: string;
				endDate?: string;
				visibility?: "hidden" | "visible";
				positiveOnly?: boolean;
			} = {},
		): Promise<FinancialAccountYieldPage> {
			if (!isGuestMode()) {
				return getFinancialAccountYields({
					query: {
						...filters,
						cursor: cursor ?? undefined,
						financialAccountId,
						limit,
					},
				}).then(result => result.data);
			}
			const yields =
				((await localMeta.get("financial-account-yields")) as FinancialAccountYield[] | null) ?? [];
			const sorted = yields
				.filter(
					yieldEntry => !financialAccountId || yieldEntry.financialAccountId === financialAccountId,
				)
				.toSorted(
					(left, right) =>
						right.date.localeCompare(left.date) ||
						right.kind.localeCompare(left.kind) ||
						right.id.localeCompare(left.id),
				);
			if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Limite inválido");
			const filtered = sorted.filter(
				row =>
					(!filters.startDate || row.date.slice(0, 10) >= filters.startDate) &&
					(!filters.endDate || row.date.slice(0, 10) <= filters.endDate) &&
					(!filters.visibility || Boolean(row.isHidden) === (filters.visibility === "hidden")) &&
					(!filters.positiveOnly || (!row.isExcluded && (row.amount ?? 0) > 0)),
			);
			return localCursorPage(
				filtered,
				getUserId(),
				{ domain: "yields", filters, financialAccountId },
				row => [row.date.slice(0, 10), row.kind, row.id],
				{ cursor, limit },
			);
		},
		async update(
			id: string,
			data: { amount: number; date: string; isHidden: boolean; time: string | null },
		): Promise<void> {
			if (!isGuestMode()) {
				await patchFinancialAccountYieldsById({ body: data, path: { id } }).then(
					result => result.data,
				);
				return;
			}
			const yields =
				((await localMeta.get("financial-account-yields")) as FinancialAccountYield[] | null) ?? [];
			const existing = yields.find(yieldEntry => yieldEntry.id === id);
			if (
				existing &&
				yields.some(
					yieldEntry =>
						yieldEntry.id !== id &&
						yieldEntry.financialAccountId === existing.financialAccountId &&
						yieldEntry.date.slice(0, 10) === data.date,
				)
			)
				throw new Error("Já existe rendimento nesta conta e data");
			await localMeta.set(
				"financial-account-yields",
				yields.map(yieldEntry => (yieldEntry.id === id ? { ...yieldEntry, ...data } : yieldEntry)),
			);
		},
		async upsertAutomatic(data: {
			amount?: number;
			date: string;
			financialAccountId: string;
			isExcluded?: boolean;
			time?: string | null;
		}): Promise<FinancialAccountYield> {
			if (!isGuestMode()) {
				return postFinancialAccountYields({ body: { ...data, kind: "AUTOMATIC" } }).then(
					result => result.data,
				);
			}
			const yields =
				((await localMeta.get("financial-account-yields")) as FinancialAccountYield[] | null) ?? [];
			const existing = yields.find(
				yieldEntry =>
					yieldEntry.financialAccountId === data.financialAccountId &&
					yieldEntry.date.slice(0, 10) === data.date,
			);
			if (existing?.kind === "MANUAL") return existing;
			const saved: FinancialAccountYield = {
				amount: data.isExcluded ? null : (data.amount ?? null),
				date: data.date,
				financialAccountId: data.financialAccountId,
				id: existing?.id ?? crypto.randomUUID(),
				isExcluded: data.isExcluded ?? false,
				kind: "AUTOMATIC",
				time: data.time ?? null,
			};
			await localMeta.set(
				"financial-account-yields",
				existing
					? yields.map(yieldEntry => (yieldEntry.id === existing.id ? saved : yieldEntry))
					: [...yields, saved],
			);
			return saved;
		},
	},

	// ============== TRANSACTIONS ==============
	balanceAdjustments: {
		async create(data: BalanceAdjustmentInput) {
			if (isGuestMode()) return mutateLocalBalanceAdjustment(data);
			return postBalanceAdjustments({ body: data }).then(result => result.data);
		},
		async delete(id: string) {
			if (isGuestMode()) return mutateLocalBalanceAdjustment({ id }, true);
			return deleteBalanceAdjustmentsById({ path: { id } }).then(result => result.data);
		},
		async getAll(): Promise<BalanceAdjustment[]> {
			if (isGuestMode()) {
				const [accounts, transactions, yields, loans, books] = await Promise.all([
					localAccounts.getAll(),
					localTransactions.getAll(),
					localMeta.get("financial-account-yields"),
					localLoanPayments.getAll(),
					localCreditBooks.getAll(),
				]);
				return accounts.flatMap(row =>
					(row.data.balanceAdjustments ?? []).map(adjustment => {
						const without = {
							...row.data,
							balanceAdjustments: row.data.balanceAdjustments?.filter(
								item => item.id !== adjustment.id,
							),
						};
						const calculated = calculateFinancialAccountBalances(
							[without],
							[
								...transactions.map(item => item.data),
								...loanAccountMovements(loans.map(item => item.data)),
							],
							books.flatMap(item => creditBookRewards(item.data)),
							cachedYieldCalendar(),
							new Date(`${adjustment.date.slice(0, 10)}T12:00:00`),
							(yields as FinancialAccountYield[] | undefined) ?? [],
						)[0];
						return {
							...adjustment,
							calculatedBalance: calculated
								? assetBalance(
										calculated.assets,
										adjustment.assetCode,
										adjustment.networkId ?? null,
									)
								: "0",
						};
					}),
				);
			}
			return getBalanceAdjustments({}).then(result => result.data);
		},
		async update(id: string, data: BalanceAdjustmentInput) {
			if (isGuestMode()) return mutateLocalBalanceAdjustment({ ...data, id });
			return patchBalanceAdjustmentsById({ body: data, path: { id } }).then(result => result.data);
		},
	},

	creditCardImports: {
		async approve(
			id: string,
			includeUnmatched = true,
			options?: ImportReviewRequestOptions,
		): Promise<CreditCardImportApproval> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar faturas.");
			return postCreditCardImportsByIdApprove({
				body: { includeUnmatched },
				headers: correlationHeaders(options),
				path: { id },
			}).then(result => result.data);
		},
		async approveItem(
			importId: string,
			itemId: string,
			data?: { recurrence: { recurrenceId: string; date: string } },
			options?: ImportReviewRequestOptions,
		): Promise<CreditCardImportApproval> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar faturas.");
			return postCreditCardImportsByIdItemsByItemIdApprove({
				body: data ?? {},
				// One id per review keeps its approvals in the same batch.
				headers: correlationHeaders(options),
				path: { id: importId, itemId },
				...(data ? { authenticated: true, batch: false, responseType: "json" } : undefined),
			}).then(result => result.data);
		},
		async approveRefund(
			importId: string,
			itemId: string,
			data: {
				anticipate?: boolean;
				purchaseId?: string;
				purchase?: {
					description: string;
					storeName?: string;
					purchaseDate: string;
					totalAmount: number;
					installments: number;
					tags?: string[];
				};
				policy?: "KEEP_INSTALLMENTS" | "CANCEL_FUTURE_INSTALLMENTS";
				refundDate?: string;
			},
		): Promise<CreditCardImportApproval> {
			if (isGuestMode()) throw new Error("Conecte sua conta para revisar reembolsos.");
			return postCreditCardImportsByIdItemsByItemIdApproveRefund({
				body: data,
				path: { id: importId, itemId },
			}).then(result => result.data);
		},

		async create({
			creditCardId,
			statementId,
			file,
			password,
			provider,
		}: {
			creditCardId: string;
			statementId?: string;
			file: File;
			password?: string;
			provider: CreditCardImport["provider"];
		}): Promise<CreditCardImportCreateResult> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar faturas.");
			if (provider === "BANK_SYNC") throw new Error("Selecione um provedor de arquivo válido.");
			// The PDF is read on this device; only the extracted purchases are sent.
			const statement = await parseStatementPdf(file, provider, password);
			return postCreditCardImportsParsed({
				body: { creditCardId, fileName: file.name, statement, statementId },
			}).then(result => result.data);
		},

		async createBatch(data: {
			files: File[];
			creditCardId: string;
			provider: CreditCardImport["provider"];
			password?: string;
			statementId?: string;
			onImported?: (summary: CreditCardImportSummary) => void;
			onProgress?: (progress: ImportProgress) => void;
			onUnconfirmed?: () => void;
		}) {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar arquivos.");
			if (data.provider === "BANK_SYNC") throw new Error("Selecione um provedor de arquivo válido.");
			// Known providers are parsed locally in parallel; no PDF is uploaded and no server queue is needed.
			return importParsedCreditCardStatements({ ...data, provider: data.provider });
		},
		async delete(id: string): Promise<void> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar faturas.");
			await deleteCreditCardImportsById({ path: { id } }).then(result => result.data);
		},
		async discardItem(
			importId: string,
			itemId: string,
			options?: ImportReviewRequestOptions,
		): Promise<CreditCardImportReviewProgress> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar faturas.");
			return deleteCreditCardImportsByIdItemsByItemId({
				headers: correlationHeaders(options),
				path: { id: importId, itemId },
			}).then(result => result.data);
		},
		async get(id: string, cursor?: string): Promise<CreditCardImport> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar faturas.");

			return getCreditCardImportsById({ path: { id }, query: { cursor } }).then(result => result.data);
		},
		async getPending(): Promise<CreditCardImportSummary[]> {
			if (isGuestMode()) return [];
			return getCreditCardImports({}).then(result => result.data);
		},
		async reconcileItem(
			importId: string,
			itemId: string,
			data: {
				creditPurchaseId: string;
				sources?: Partial<
					Record<
						"debtSplit" | "description" | "purchaseDate" | "storeName" | "tags" | "time",
						"duplicate" | "imported"
					>
				>;
			},
			options?: ImportReviewRequestOptions,
		): Promise<CreditCardImportItemsChange> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar faturas.");
			return postCreditCardImportsByIdItemsByItemIdReconcile({
				body: data,
				headers: correlationHeaders(options),
				path: { id: importId, itemId },
			}).then(result => result.data);
		},
		async refundSources(importId: string): Promise<
			Array<{
				id: string;
				description: string;
				purchaseDate: string;
				totalAmount: number;
				refundableAmount: number;
				installments: number;
				storeName?: string | null;
			}>
		> {
			if (isGuestMode()) throw new Error("Conecte sua conta para revisar reembolsos.");
			return getCreditCardImportsByIdRefundSources({ path: { id: importId } }).then(
				result => result.data,
			);
		},
		async saveRefundReview(
			importId: string,
			itemId: string,
			data: Parameters<typeof postCreditCardImportsByIdItemsByItemIdApproveRefund>[0]["body"],
		) {
			if (isGuestMode()) throw new Error("Conecte sua conta para revisar reembolsos.");
			return patchCreditCardImportsByIdItemsByItemIdRefundReview({
				body: data,
				path: { id: importId, itemId },
			}).then(result => result.data);
		},
		async updateItem(
			importId: string,
			itemId: string,
			data: Omit<
				Partial<
					Pick<
						CreditCardImportItem,
						| "currency"
						| "description"
						| "installments"
						| "isSelected"
						| "isStatementCharge"
						| "originalAmount"
						| "purchaseDate"
						| "storeName"
						| "tags"
						| "time"
						| "totalAmount"
					>
				>,
				"debtSplit"
			> & {
				taxes?: { name: string; amount: number }[];
				taxPurchaseItemId?: string;
				debtSplit?: DebtSplitInput | null;
				statementDate?: string;
				dueDate?: string;
			},
			options?: ImportReviewRequestOptions,
		): Promise<CreditCardImportItemsChange> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar faturas.");
			return patchCreditCardImportsByIdItemsByItemId({
				body: data,
				headers: correlationHeaders(options),
				path: { id: importId, itemId },
			}).then(result => result.data);
		},
	},

	creditCards: {
		async addPurchase(
			cardId: string,
			data: {
				isStatementCharge?: boolean;
				debtSplit?: DebtSplitInput;
				description?: string;
				currency?: string;
				originalAmount?: number | null;
				exchangeRate?: number | null;
				fees?: import("./api").FinancialFee[];
				storeName?: string;
				installments?: number;
				matchDebtEventId?: string;
				purchaseDate: string;
				recurrenceId?: string;
				recurrenceOccurrenceDate?: string;
				statementDate?: string | null;
				targetAmount?: number | null;
				time?: string | null;
				tags?: string[];
				totalAmount: number;
			},
		): Promise<CreditPurchase[]> {
			if (!isGuestMode()) {
				return postCreditCardsByIdPurchases({
					body: {
						...data,
						fees: data.fees?.map(fee => ({
							...fee,
							amount: fiatAmount(
								fee.amount,
								fee.assetCode ?? data.currency ?? activeCurrency(),
							),
						})),
					},
					path: { id: cardId },
				}).then(result => result.data);
			}
			const card = (await localCreditCards.getById(cardId))?.data;
			if (!card) throw new Error("Cartão não encontrado");
			const account = (await localAccounts.getById(card.financialAccountId))?.data;
			const targetCurrency = card.currency ?? primaryCurrency(account) ?? "BRL";
			const money = await convertLocalMoney(
				data.totalAmount,
				data.purchaseDate,
				data.currency ?? targetCurrency,
				targetCurrency,
				data.fees ?? [],
				undefined,
				{ feeCurrency: targetCurrency, targetAmount: data.targetAmount },
			);
			data = {
				...data,
				...money,
				debtSplit: await convertFixedSplitAtDate(
					data.debtSplit,
					data.purchaseDate,
					money.currency,
					money.bookingCurrency,
					(date, from, to) => guestRate(String(date), from, to),
				),
				totalAmount: fiatAmount(money.amount, money.bookingCurrency),
			};
			const rewards = data.isStatementCharge
				? {}
				: await guestCashbackSnapshot(
						card,
						money.amount,
						card.currency ?? primaryCurrency(account) ?? "BRL",
						data.purchaseDate,
					);
			let purchaseId = "";
			await mutateLocalCreditBook(cardId, book => {
				if (data.isStatementCharge) {
					if (data.debtSplit || (data.installments ?? 1) !== 1)
						throw new Error("Encargos não permitem rateio ou parcelamento");
					const statement = ensureBookStatement(book, data.purchaseDate);
					purchaseId = crypto.randomUUID();
					book.charges.push({
						amountCents: moneyCents(data.totalAmount, 1, book.card.currency),
						chargeDate: data.purchaseDate,
						description: data.description ?? "Encargo",
						externalId: null,
						id: purchaseId,
						isSettled: false,
						settledByPurchaseId: null,
						statementId: statement.id,
						time: data.time ?? getCurrentLocalTime(),
					});
					return;
				}
				const existing = data.recurrenceId
					? book.purchases.find(
							p =>
								p.recurrenceId === data.recurrenceId &&
								p.recurrenceOccurrenceDate === data.recurrenceOccurrenceDate,
						)
					: null;
				if (existing) {
					purchaseId = existing.id;
					return;
				}
				const { statementDate, ...purchaseData } = data;
				const p = newBookPurchase(book, {
					...purchaseData,
					fees: data.fees?.map(fee => ({
						...fee,
						amount: fiatAmount(fee.amount, fee.assetCode ?? money.bookingCurrency),
					})),
					...rewards,
					debtSplitRule: data.debtSplit ?? null,
					description: data.description ?? "",
					installments: data.installments ?? 1,
					storeName: data.storeName ?? null,
					tags: validateTags(data.tags),
					time: data.time ?? getCurrentLocalTime(),
				});
				if (statementDate) setBookPurchaseStatement(book, p.id, statementDate);
				purchaseId = p.id;
			});
			return creditBookEntries(await readLocalCreditBook(cardId))
				.filter(row => row.purchaseId === purchaseId || row.id === purchaseId)
				.map(toPurchasePresentation);
		},
		async anticipatePurchase(
			cardId: string,
			purchaseId: string,
			data: { anticipationDate: string; discount?: number; installmentNumbers: number[] },
		): Promise<void> {
			if (isGuestMode()) {
				await mutateLocalCreditBook(cardId, book => {
					anticipateBookInstallments(
						book,
						resolveBookInstallment(book, purchaseId)?.purchaseId ?? purchaseId,
						data,
					);
				});
				return;
			}
			await postCreditCardsByIdPurchasesByPurchaseIdAnticipate({
				body: data,
				path: { id: cardId, purchaseId },
			});
		},
		async approveRefundReview(
			cardId: string,
			reviewId: string,
			data: {
				purchaseId?: string;
				purchase?: {
					description: string;
					storeName?: string;
					purchaseDate: string;
					totalAmount: number;
					installments: number;
					tags?: string[];
				};
				policy?: "KEEP_INSTALLMENTS" | "CANCEL_FUTURE_INSTALLMENTS";
			},
		): Promise<void> {
			if (!isGuestMode()) {
				await postCreditCardsByIdRefundReviewsByReviewIdApprove({
					body: data,
					path: { id: cardId, reviewId },
				}).then(result => result.data);
				return;
			}
			const review = (await localCreditRefundReviews.getById(reviewId))?.data;
			if (!review || review.creditCardId !== cardId)
				throw new Error("Reembolso pendente não encontrado");
			await mutateLocalCreditBook(
				cardId,
				book => {
					const purchase = data.purchaseId
						? book.purchases.find(p => p.id === data.purchaseId)
						: data.purchase
							? newBookPurchase(book, {
									...data.purchase,
									storeName: data.purchase.storeName ?? null,
									tags: validateTags(data.purchase.tags),
								})
							: null;
					if (!purchase) throw new Error("Vincule ou revise a compra original");
					const original = review.original;
					const refund = addBookRefund(book, purchase.id, {
						amount: Math.abs(original.totalAmount),
						creditDate: original.purchaseDate.slice(0, 10),
						id: reviewId,
						policy: data.policy,
					});
					refund.time = original.time ?? null;
				},
				undefined,
				reviewId,
			);
		},
		/** Turns a purchase into a fee of another one of the same statement; only synced books keep external ids to preserve. */
		async associatePurchaseAsFee(
			cardId: string,
			purchaseId: string,
			targetPurchaseId: string,
		): Promise<void> {
			if (isGuestMode()) throw new Error("Indisponível no modo visitante.");
			await postCreditCardsByIdPurchasesByPurchaseIdAssociateFee({
				body: { targetPurchaseId },
				path: { id: cardId, purchaseId },
			});
		},
		async confirmPaymentSuggestion(
			cardId: string,
			input: {
				accountAmount?: number;
				amount: number;
				attemptId: string;
				date: string;
				financialAccountId: string;
				statementId: string;
			},
		): Promise<{ transaction: Pick<Transaction, "id"> }> {
			if (isGuestMode()) return confirmLocalSuggestedPayment(cardId, input);
			return postCreditCardsByIdPaymentSuggestionsConfirm({ body: input, path: { id: cardId } }).then(
				result => result.data,
			);
		},
		async createFromAccount(
			account: FinancialAccount,
			details: NonNullable<FinancialAccountDraft["creditCard"]>,
		) {
			const card: CreditCard = {
				accountName: account.name,
				cardNetwork: details.cardNetwork ?? null,
				cashbackAccountId: details.cashbackAccountId ?? null,
				cashbackRate: details.cashbackRate ?? null,
				cashbackYieldPeriod: details.cashbackYieldPeriod ?? null,
				cashbackYieldReferencePercentage: details.cashbackYieldReferencePercentage ?? null,
				cashbackYieldReferenceRate: details.cashbackYieldReferenceRate ?? null,
				creditLimit: details.creditLimit,
				currency: primaryCurrency(account) ?? activeCurrency(),
				currentStatement: null,
				dueDay: details.dueDay,
				excludeFromTotals: false,
				financialAccountId: account.id,
				id: crypto.randomUUID(),
				lastFourDigits: details.lastFourDigits ?? null,
				limit: {
					availableLimit: details.creditLimit,
					effectiveLimit: details.creditLimit,
					temporaryCredit: 0,
					usedLimit: 0,
				},
				paymentAccountId: details.paymentAccountId ?? null,
				paymentSuggestionsEnabled: details.paymentSuggestionsEnabled ?? true,
				restrictedStoreId: details.restrictedStoreId ?? null,
				securityDeposit: details.securityDeposit ?? null,
				statementDay: details.statementDay,
				workingDueDate: localAccountCardRules(account).workingDueDate,
			};
			await localCreditCards.put(card, card.id);
			return card;
		},
		async deletePurchase(cardId: string, purchaseId: string): Promise<void> {
			if (!isGuestMode()) {
				await deleteCreditCardsByIdPurchasesByPurchaseId({ path: { id: cardId, purchaseId } }).then(
					result => result.data,
				);
				return;
			}
			await mutateLocalCreditBook(cardId, book => {
				const r = book.refunds.find(r => r.id === purchaseId);
				if (r) {
					removeBookRefund(book, r.purchaseId, r.id);
					return;
				}
				if (book.charges.some(ch => ch.id === purchaseId)) {
					book.deletedChargeIds = [...new Set([...(book.deletedChargeIds ?? []), purchaseId])];
					book.charges = book.charges.filter(ch => ch.id !== purchaseId);
					return;
				}
				removeBookPurchase(book, purchaseId);
			});
		},
		async getAll(): Promise<CreditCard[]> {
			if (isGuestMode()) {
				const [storedCards, storedAccounts, storedStatements, storedReviews] = await Promise.all([
					localCreditCards.getAll(),
					localAccounts.getAll(),
					localCreditCardStatements.getAll(),
					localCreditRefundReviews.getAll(),
				]);
				const reviewCounts = new Map<string, number>();
				for (const { data: review } of storedReviews)
					if (review.requiresRefundReview)
						reviewCounts.set(
							review.creditCardId,
							(reviewCounts.get(review.creditCardId) ?? 0) + 1,
						);
				const accounts = new Map(storedAccounts.map(item => [item.data.id, item.data]));
				const statementsByCard = Map.groupBy(
					storedStatements.map(item => item.data),
					statement => statement.creditCardId,
				);
				return Promise.all(
					storedCards
						.filter(({ data: card }) => !accounts.get(card.financialAccountId)?.isHidden)
						.map(async ({ data: card }) => {
							const statements = await withGuestCardPayments(
								card.id,
								statementsByCard.get(card.id) ?? [],
							);
							return {
								...card,
								...cardRuleValues(
									localAccountCardRules(accounts.get(card.financialAccountId)),
								),
								accountName:
									card.accountName ||
									accounts.get(card.financialAccountId)?.name ||
									accounts.get(card.financialAccountId)?.institution?.name ||
									null,
								currentStatement: getCurrentCreditCardStatement(statements, card) ?? null,
								limit: calculateCreditCardLimit(card, statements),
								pendingRefundReviewCount: reviewCounts.get(card.id) ?? 0,
							};
						}),
				);
			}
			const owner = getCurrentCacheIdentity();
			if (!owner) throw new Error("Identidade local indisponível.");
			const cards = await getCreditCards({}).then(result => result.data);
			cacheRemoteData(
				localCreditCards.replaceSnapshot(
					cards.map(card => ({ data: card, localId: card.id, syncedAt: Date.now() })),
					owner,
				),
			);
			return withAccountNicknames(cards, card => card.financialAccountId);
		},
		async getBook(cardId: string): Promise<CreditBookView> {
			return isGuestMode()
				? readLocalCreditBook(cardId)
				: getCreditCardsByIdBook({ path: { id: cardId } }).then(result => result.data);
		},
		async getPaymentSuggestions(): Promise<import("./api").PaymentSuggestion[]> {
			if (!isGuestMode()) return getCreditCardsPaymentSuggestions({}).then(result => result.data);
			const [cards, accounts] = await Promise.all([
				dataService.creditCards.getAll(),
				dataService.accounts.getAll(),
			]);
			const primary = accounts.find(
				account => account.isPrimary && ["CHECKING", "CASH"].includes(account.type),
			);
			const statementDefault = accounts.find(
				account =>
					account.isDefaultForStatements &&
					["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(account.type),
			);
			const transactionRows = await localTransactions.getAll();
			return (
				await Promise.all(
					cards
						.filter(card => card.paymentSuggestionsEnabled !== false)
						.map(async card => {
							const payer = accounts.find(
								account =>
									account.id ===
										(card.paymentAccountId ?? statementDefault?.id ?? primary?.id) &&
									!["CREDIT_CARD", "REWARDS"].includes(account.type),
							);
							if (!payer) return [];
							return pendingStatementPayments(
								await readLocalCreditBook(card.id, undefined, transactionRows),
							).map(row => ({
								...row,
								cardName: card.accountName ?? "Cartão de crédito",
								financialAccountId: payer.id,
							}));
						}),
				)
			).flat();
		},
		async getPurchaseEditDetails(cardId: string, purchaseId: string): Promise<CreditPurchaseEditDetails> {
			if (!isGuestMode()) {
				const purchase = await getCreditCardsByIdPurchasesByPurchaseId({
					path: { id: cardId, purchaseId },
				}).then(result => result.data);
				if (!purchase) throw new Error("Compra não encontrada");
				return purchase;
			}
			const book = await readLocalCreditBook(cardId);
			const purchase = book.purchases.find(row => row.id === purchaseId);
			if (!purchase) throw new Error("Compra não encontrada");
			return {
				...bookRefinancingLinks(book).get(purchase.id),
				currency: purchase.currency,
				debtSplit: purchase.debtSplitRule
					? ((await hydrateLocalDebtSplit(
							purchase.totalAmountCents / currencyScale(book.card.currency),
							purchase.debtSplitRule,
							book.card.currency,
						)) ?? null)
					: null,
				exchangeRate: purchase.exchangeRate,
				externalId: purchase.externalId ?? null,
				fees: purchase.fees,
				id: purchase.id,
				installmentImportedNumbers: purchase.installmentImportedNumbers ?? [],
				originalAmount: purchase.originalAmount,
				purchaseDate: purchase.purchaseDate,
				statementDate:
					book.statements.find(
						row =>
							row.id ===
							book.installments.find(
								item => item.purchaseId === purchase.id && item.number === 1,
							)?.statementId,
					)?.statementDate ??
					purchase.installmentStatementDates?.[0]?.statementDate ??
					null,
				time: purchase.time ?? null,
				totalAmountCents: purchase.totalAmountCents,
			};
		},
		async getRefundReviews(
			cardId: string,
		): Promise<Array<{ id: string; original: CreditPurchase; creditCardId: string }>> {
			if (!isGuestMode())
				return (
					await getCreditCardsByIdRefundReviews({ path: { id: cardId } }).then(
						result => result.data,
					)
				).map(row => ({
					...row,
					creditCardId: cardId,
				}));
			return (await localCreditRefundReviews.getAll())
				.filter(row => !row.deleted && row.data.creditCardId === cardId)
				.map(row => ({ creditCardId: cardId, id: row.localId, original: row.data.original }));
		},
		async getStatement(cardId: string, statementId: string): Promise<CreditCardStatementDetail> {
			if (!isGuestMode())
				return getCreditCardsByIdStatementsByStatementId({ path: { id: cardId, statementId } }).then(
					result => result.data,
				);
			const transactionRows = await localTransactions.getAll();
			const book = await projectGuestRecurrenceCreditBook(
				await readLocalCreditBook(cardId, undefined, transactionRows),
				await dataService.recurrences.getAll(),
				shiftRecurrenceDate(getLocalDateKey(), 1),
				`${new Date().getFullYear() + 2}-12-31`,
				(await localRecurrenceOccurrences.getAll()).map(row => row.data),
			);
			const statements = replayCreditBook(book).statements;
			const statement = statements.find(s => s.id === statementId);
			if (!statement) throw new Error("Fatura não encontrada");
			const refundPlacement = refundPaymentPlacement(statements);
			const purchases = await Promise.all(
				creditBookEntries(book)
					.filter(
						row =>
							// Canceled installments never reach an invoice; the refund history keeps them.
							!row.isReimbursed &&
							(row.isRefund && refundPlacement.has(row.id)
								? refundPlacement.get(row.id)
								: row.statementId) === statement.id,
					)
					.map(async row => {
						const p = toPurchasePresentation(row);
						const rule = row.purchaseId
							? book.purchases.find(p => p.id === row.purchaseId)?.debtSplitRule
							: null;
						return {
							...p,
							debtSplit: rule
								? await hydrateLocalDebtSplit(
										bookPurchase(book, row.purchaseId!).totalAmountCents /
											currencyScale(book.card.currency),
										rule,
										book.card.currency,
									)
								: null,
							tags: p.tags ?? [],
						};
					}),
			);
			const payments = transactionRows
				.filter(
					row =>
						!row.deleted &&
						row.data.paymentCreditCardId === cardId &&
						statement.paymentIds.includes(row.data.id),
				)
				.map(row => row.data);
			return {
				...statement,
				payments,
				purchases,
				totalAmount: Number(statement.totalAmount) + statement.chargesAmount,
			} as CreditCardStatementDetail;
		},

		async getStatementOwner(statementId: string): Promise<string | null> {
			if (!isGuestMode())
				return (await getCreditCardsStatementOwnerByStatementId({ path: { statementId } })).data
					.creditCardId;
			const statement = await localCreditCardStatements.getById(statementId);
			return statement?.data.creditCardId ?? null;
		},
		async getStatementPage(
			cardId: string,
			options: { cursor?: string; isPaid?: boolean; limit?: number } = {},
		): Promise<CreditCardStatementPage> {
			if (isGuestMode()) {
				const existingBook = await readLocalCreditBook(cardId);
				const rows = listedRecurrenceStatements(
					existingBook,
					await projectGuestRecurrenceCreditBook(
						existingBook,
						await dataService.recurrences.getAll(),
						shiftRecurrenceDate(getLocalDateKey(), 1),
						`${new Date().getFullYear() + 2}-12-31`,
						(await localRecurrenceOccurrences.getAll()).map(row => row.data),
					),
				)
					.filter(s => options.isPaid === undefined || s.isPaid === options.isPaid)
					.toSorted(
						(a, b) => b.statementDate.localeCompare(a.statementDate) || b.id.localeCompare(a.id),
					);
				const page = localCursorPage(
					rows,
					getUserId(),
					{ cardId, domain: "statements", isPaid: options.isPaid },
					row => [row.statementDate, row.id],
					{ cursor: options.cursor, limit: options.limit ?? 24 },
				);
				return {
					...page,
					items: page.items.map(row => ({
						...row,
						totalAmount: Number(row.totalAmount) + row.chargesAmount,
					})),
				};
			}
			const owner = getCurrentCacheIdentity();
			if (!owner) throw new Error("Identidade local indisponível.");

			const page = await getCreditCardsByIdStatements({ path: { id: cardId }, query: options }).then(
				result => result.data,
			);
			cacheRemoteData(
				localCreditCardStatements.bulkPut(
					page.items.map(statement => ({
						data: statement,
						localId: statement.id,
						syncedAt: Date.now(),
					})),
					owner,
				),
			);
			return page;
		},
		async getStatements(cardId: string, isPaid?: boolean): Promise<CreditCardStatement[]> {
			const statements: CreditCardStatement[] = [];
			let cursor: string | undefined;
			do {
				const page = await this.getStatementPage(cardId, { cursor, isPaid, limit: 100 });
				statements.push(...page.items);
				cursor = page.hasMore ? (page.nextCursor ?? undefined) : undefined;
			} while (cursor);
			if (!isGuestMode()) {
				const owner = getCurrentCacheIdentity();
				if (!owner) throw new Error("Identidade local indisponível.");
				const snapshot = statements.map(statement => ({
					data: statement,
					localId: statement.id,
					syncedAt: Date.now(),
				}));
				if (isPaid === undefined)
					cacheRemoteData(
						localCreditCardStatements.replaceSlice(
							snapshot,
							statement => statement.creditCardId === cardId,
							owner,
						),
					);
				else cacheRemoteData(localCreditCardStatements.bulkPut(snapshot, owner));
			}
			return statements;
		},
		async payCard(
			cardId: string,
			data: { amount: number; date: string; financialAccountId: string; time?: string | null },
		): Promise<{ transaction: Pick<Transaction, "id"> }> {
			if (!isGuestMode()) {
				const result = await postCreditCardsByIdPayments({ body: data, path: { id: cardId } }).then(
					result => result.data,
				);
				cacheRemoteData(localTransactions.put(result.transaction, result.transaction.id));
				return result;
			}
			const [card, account] = await Promise.all([
				localCreditCards.getById(cardId),
				localAccounts.getById(data.financialAccountId),
			]);
			if (!card) throw new Error("Cartão não encontrado");
			if (!account || account.data.type === "CREDIT_CARD" || account.data.type === "REWARDS")
				throw new Error("Selecione uma conta com saldo próprio");
			if (data.amount <= 0) throw new Error("Informe um valor maior que zero");
			const transaction: Transaction = {
				amount: data.amount,
				createdAt: new Date().toISOString(),
				date: data.date,
				id: crypto.randomUUID(),
				originFinancialAccountId: data.financialAccountId,
				paymentCreditCardId: cardId,
				time: data.time === undefined ? getCurrentLocalTime() : data.time,
				type: "EXPENSE",
			};
			await localTransactions.put(transaction, transaction.id);
			return { transaction };
		},
		async refinancePurchase(
			cardId: string,
			purchaseId: string,
			data: {
				feeAmount?: number;
				totalAmount?: number;
				installments: number;
				purchaseDate: string;
				time?: string | null;
				sourceTime?: string | null;
			},
		): Promise<{ purchases: CreditPurchase[]; settledAmount: number; totalAmount: number }> {
			if (isGuestMode()) {
				const result = await mutateLocalCreditBook(cardId, book =>
					refinanceBookPurchase(
						book,
						resolveBookInstallment(book, purchaseId)?.purchaseId ?? purchaseId,
						data,
					),
				);
				return {
					...result,
					purchases: creditBookEntries(await readLocalCreditBook(cardId)).map(
						toPurchasePresentation,
					),
				};
			}
			return postCreditCardsByIdPurchasesByPurchaseIdRefinance({
				body: data,
				path: { id: cardId, purchaseId },
			}).then(result => result.data);
		},
		async refundPurchase(
			cardId: string,
			purchaseId: string,
			data: {
				amount?: number;
				date?: string;
				policy?: "KEEP_INSTALLMENTS" | "CANCEL_FUTURE_INSTALLMENTS";
				canceledInstallmentNumbers?: number[];
				/** Who the refunded amount belongs to; absent splits it across the purchase participants. */
				debtSplitRule?: DebtSplitInput | null;
				/** Anticipate the open installments into the refund's invoice before crediting it. */
				anticipate?: boolean;
			},
		): Promise<CreditPurchase> {
			const date = data.date;
			if (!isGuestMode())
				return postCreditCardsByIdPurchasesByPurchaseIdRefunds({
					body: {
						amount: data.amount,
						anticipate: data.anticipate,
						canceledInstallmentNumbers: data.canceledInstallmentNumbers,
						debtSplitRule: data.debtSplitRule,
						policy: data.policy,
						purchaseDate: date,
					},
					path: { id: cardId, purchaseId },
				}).then(result => result.data);
			const refund = await mutateLocalCreditBook(cardId, book => {
				const id = resolveBookInstallment(book, purchaseId)?.purchaseId ?? purchaseId;
				return data.anticipate
					? addAnticipatedBookRefund(book, id, { amount: data.amount, creditDate: date })
					: addBookRefund(book, id, {
							amount: data.amount,
							canceledInstallmentNumbers: data.canceledInstallmentNumbers,
							creditDate: date,
							debtSplitRule: data.debtSplitRule,
							policy: data.policy,
						});
			});
			return toPurchasePresentation(
				creditBookEntries(await readLocalCreditBook(cardId)).find(row => row.id === refund.id)!,
			);
		},
		async setPayer(cardId: string, paymentAccountId: string | null, paymentSuggestionsEnabled: boolean) {
			if (!isGuestMode())
				return putCreditCardsByIdPayer({
					body: { paymentAccountId, paymentSuggestionsEnabled },
					path: { id: cardId },
				}).then(result => result.data);
			const [card, accounts] = await Promise.all([
				localCreditCards.getById(cardId),
				dataService.accounts.getAll(),
			]);
			if (!card) throw new Error("Cartão não encontrado");
			if (
				paymentAccountId &&
				!accounts.some(
					account =>
						account.id === paymentAccountId && !["CREDIT_CARD", "REWARDS"].includes(account.type),
				)
			)
				throw new Error("Conta pagadora indisponível");
			await localCreditCards.put({ ...card.data, paymentAccountId, paymentSuggestionsEnabled }, cardId);
		},
		async setStatementAmount(
			cardId: string,
			statementId: string,
			amount: number | null,
			dates?: { statementDate: string; dueDate: string },
		): Promise<void> {
			if (amount !== null && !Number.isFinite(amount)) throw new RangeError("Valor da fatura inválido");
			if (isGuestMode()) {
				await mutateLocalCreditBook(cardId, book =>
					setBookStatementAmount(book, statementId, amount, dates),
				);
				return;
			}
			await patchCreditCardsByIdStatementsByStatementIdAmount({
				body: { amount, dates },
				path: { id: cardId, statementId },
			}).then(result => result.data);
		},

		async setStatementCutoff(cardId: string, statementDate: string | null): Promise<void> {
			if (isGuestMode()) {
				const stored = await localCreditCards.getById(cardId);
				if (!stored) throw new Error("Cartão não encontrado.");
				if (statementDate) {
					const statement = (await this.getStatements(cardId)).find(
						row => !row.isForecast && row.statementDate.slice(0, 10) === statementDate,
					);
					if (!statement) throw new Error("Fatura não encontrada.");
				}
				await localCreditCards.put(
					{
						...stored.data,
						ignoreStatementsBefore: statementDate ? statementCutoffAfter(statementDate) : null,
					},
					cardId,
				);
				return;
			}
			await patchCreditCardsByIdStatementCutoff({ body: { statementDate }, path: { id: cardId } }).then(
				result => result.data,
			);
		},
		async updatePurchase(
			cardId: string,
			purchaseId: string,
			data:
				| { installmentAmount: number }
				| {
						creditCardId?: string;
						debtSplit?: DebtSplitInput | null;
						description: string;
						currency?: string;
						originalAmount?: number | null;
						exchangeRate?: number | null;
						fees?: import("./api").FinancialFee[];
						installments: number;
						storeName?: string | null;
						purchaseDate: string;
						statementDate?: string | null;
						targetAmount?: number | null;
						time?: string | null;
						tags: string[];
						totalAmount: number;
				  },
		): Promise<CreditPurchase> {
			if (!isGuestMode()) {
				return patchCreditCardsByIdPurchasesByPurchaseId({
					body:
						"installmentAmount" in data
							? data
							: {
									...data,
									fees: data.fees?.map(fee => ({
										...fee,
										amount: fiatAmount(
											fee.amount,
											fee.assetCode ??
												("currency" in data ? data.currency : undefined) ??
												activeCurrency(),
										),
									})),
								},
					path: { id: cardId, purchaseId },
				}).then(result => result.data);
			}
			const destinationCardId = "creditCardId" in data ? (data.creditCardId ?? cardId) : cardId;
			let money: Awaited<ReturnType<typeof convertLocalMoney>> | undefined;
			if (!("installmentAmount" in data)) {
				const targetCard = (await localCreditCards.getById(destinationCardId))?.data;
				const account = targetCard
					? (await localAccounts.getById(targetCard.financialAccountId))?.data
					: undefined;
				const targetCurrency = targetCard?.currency ?? primaryCurrency(account) ?? "BRL";
				money = await convertLocalMoney(
					data.totalAmount,
					data.purchaseDate,
					data.currency ?? targetCurrency,
					targetCurrency,
					data.fees ?? [],
					undefined,
					{ feeCurrency: targetCurrency, targetAmount: data.targetAmount },
				);
				data = {
					...data,
					debtSplit: await convertFixedSplitAtDate(
						data.debtSplit,
						data.purchaseDate,
						money.currency,
						money.bookingCurrency,
						(date, from, to) => guestRate(String(date), from, to),
					),
					totalAmount: fiatAmount(money.amount, money.bookingCurrency),
				};
			}

			const targetRewardCard =
				destinationCardId !== cardId
					? (await localCreditCards.getById(destinationCardId))?.data
					: undefined;
			const sourceRewardBook = targetRewardCard ? await readLocalCreditBook(cardId) : undefined;
			const sourceRewardPurchase = sourceRewardBook
				? bookPurchase(
						sourceRewardBook,
						sourceRewardBook.installments.find(row => row.id === purchaseId)?.purchaseId ??
							purchaseId,
					)
				: undefined;
			const movedRewards =
				targetRewardCard && sourceRewardPurchase
					? await guestCashbackSnapshot(
							targetRewardCard,
							"installmentAmount" in data
								? (sourceRewardPurchase.totalAmountCents -
										(sourceRewardBook!.installments.find(row => row.id === purchaseId)
											?.amountCents ?? 0) +
										moneyCents(
											data.installmentAmount,
											1,
											sourceRewardBook!.card.currency,
										)) /
										currencyScale(sourceRewardBook!.card.currency)
								: data.totalAmount,
							targetRewardCard.currency ?? "BRL",
							"purchaseDate" in data ? data.purchaseDate : sourceRewardPurchase.purchaseDate,
						)
					: {};
			const update = (book: CreditBook) => {
				const id = resolveBookInstallment(book, purchaseId)?.purchaseId ?? purchaseId;
				const p = bookPurchase(book, id);
				const previousTotal = p.totalAmountCents;
				assertImportedPurchaseEdit(
					p.installmentAmountsCents.length,
					[
						...new Set([
							...(p.installmentImportedNumbers ?? []),
							...book.installments
								.filter(row => row.purchaseId === p.id && row.hasImportedAmount)
								.map(row => row.number),
						]),
					],
					{
						installmentNumber:
							"installmentAmount" in data
								? resolveBookInstallment(book, purchaseId)?.number
								: undefined,
						installments: "installments" in data ? data.installments : undefined,
					},
				);
				if ("installmentAmount" in data) {
					const i = resolveBookInstallment(book, purchaseId);
					if (!i) throw new Error("Parcela não encontrada");
					const amounts = [...p.installmentAmountsCents];
					amounts[i.number - 1] = moneyCents(data.installmentAmount, 1, book.card.currency);
					p.installmentAmountsCents = amounts;
					p.totalAmountCents = amounts.reduce((a, b) => a + b, 0);
					if ("amountCents" in i) i.amountCents = amounts[i.number - 1]!;
				} else {
					if (money)
						Object.assign(p, {
							currency: money.currency,
							exchangeRate: money.exchangeRate,
							fees: money.fees,
							originalAmount: money.originalAmount,
						});
					const count = data.installments ?? p.installmentAmountsCents.length;
					const total = moneyCents(
						data.totalAmount ?? p.totalAmountCents / currencyScale(book.card.currency),
						1,
						book.card.currency,
					);
					if (data.totalAmount !== undefined || data.installments !== undefined) {
						p.installmentAmountsCents = distributePurchaseCents(
							total,
							count,
							new Map([
								...(p.installmentImportedNumbers ?? []).map(
									number => [number, p.installmentAmountsCents[number - 1]!] as const,
								),
								...book.installments
									.filter(
										i =>
											i.purchaseId === p.id && i.number <= count && i.hasImportedAmount,
									)
									.map(i => [i.number, i.amountCents] as const),
							]),
							book.card.installmentRemainderOnFirst,
						);
						p.totalAmountCents = total;
						book.installments = book.installments.filter(
							i => i.purchaseId !== p.id || i.number <= count,
						);
						p.installmentStatementDates = p.installmentStatementDates?.slice(0, count);
						p.installmentImportedNumbers = p.installmentImportedNumbers?.filter(
							number => number <= count,
						);
						for (const i of book.installments.filter(i => i.purchaseId === p.id))
							i.amountCents = p.installmentAmountsCents[i.number - 1]!;
					}
					if (data.description !== undefined) p.description = data.description;
					if (data.storeName !== undefined) p.storeName = data.storeName ?? null;
					if (data.purchaseDate !== undefined)
						updateBookPurchaseDate(book, p.id, data.purchaseDate);
					if (data.statementDate !== undefined)
						setBookPurchaseStatement(book, p.id, data.statementDate);
					if (data.time !== undefined) p.time = data.time;
					if (data.tags !== undefined) p.tags = validateTags(data.tags);
					if (data.debtSplit !== undefined) p.debtSplitRule = data.debtSplit;
				}
				resizePurchaseCashback(p, previousTotal);
				p.updatedAt = new Date().toISOString();
			};
			if (destinationCardId === cardId) await mutateLocalCreditBook(cardId, update);
			else {
				await transferLocalCreditBookPurchase(cardId, destinationCardId, purchaseId, (book, card) => {
					update(book);
					const rootId =
						book.installments.find(item => item.id === purchaseId)?.purchaseId ?? purchaseId;
					const purchase = bookPurchase(book, rootId);
					Object.assign(
						purchase,
						{
							cashbackAccountId: null,
							cashbackAmount: null,
							cashbackYieldPeriod: null,
							cashbackYieldReferencePercentage: null,
							cashbackYieldReferenceRate: null,
						},
						movedRewards,
					);
				});
			}

			return toPurchasePresentation(
				creditBookEntries(await readLocalCreditBook(destinationCardId)).find(
					row => row.id === purchaseId || row.purchaseId === purchaseId,
				)!,
			);
		},
		async updateRefund(
			cardId: string,
			purchaseId: string,
			refundId: string,
			data: {
				amount: number;
				date: string;
				canceledInstallmentNumbers?: number[];
				debtSplitRule?: DebtSplitInput | null;
			},
		): Promise<CreditPurchase> {
			if (!isGuestMode())
				return patchCreditCardsByIdPurchasesByPurchaseIdRefundsByRefundId({
					body: {
						amount: data.amount,
						canceledInstallmentNumbers: data.canceledInstallmentNumbers,
						debtSplitRule: data.debtSplitRule,
						purchaseDate: data.date,
					},
					path: { id: cardId, purchaseId, refundId },
				}).then(result => result.data);
			await mutateLocalCreditBook(cardId, book =>
				updateBookRefund(book, purchaseId, refundId, {
					amount: data.amount,
					canceledInstallmentNumbers: data.canceledInstallmentNumbers,
					creditDate: data.date,
					debtSplitRule: data.debtSplitRule,
				}),
			);
			return toPurchasePresentation(
				creditBookEntries(await readLocalCreditBook(cardId)).find(row => row.id === refundId)!,
			);
		},
		async updateStatementDates(
			cardId: string,
			statementId: string,
			dates: { statementDate: string; dueDate: string },
		): Promise<void> {
			if (isGuestMode()) {
				await mutateLocalCreditBook(cardId, book =>
					updateBookStatementDates(book, statementId, dates),
				);
				return;
			}
			await patchCreditCardsByIdStatementsByStatementId({
				body: dates,
				path: { id: cardId, statementId },
			}).then(result => result.data);
		},
	},

	// ============== DASHBOARD ==============
	dashboard: {
		async get(dateRange?: { endDate?: string; startDate?: string }): Promise<Dashboard> {
			if (isGuestMode()) {
				const [accounts, transactions, loans, debts, recurrences, cards, rawStatements] =
					await Promise.all([
						dataService.accounts.getAll(),
						dataService.transactions.getAll(),
						dataService.loans.getAll(),
						dataService.debts.getLedger(),
						dataService.recurrences.getAll(),
						dataService.creditCards.getAll(),
						localCreditCardStatements.getAll().then(items => items.map(item => item.data)),
					]);
				const statements = (
					await Promise.all(
						cards.map(async card =>
							withGuestCardPayments(
								card.id,
								rawStatements.filter(item => item.creditCardId === card.id),
							),
						),
					)
				).flat();
				const now = new Date();
				const rangeStart = new Date(
					`${dateRange?.startDate ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`}T00:00:00`,
				);
				const rangeEnd = new Date(
					`${dateRange?.endDate ?? getLocalDateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0))}T23:59:59`,
				);
				const [accountRecords, cashbackPurchases, holidays, yields, loanPaymentRows] =
					await Promise.all([
						localAccounts.getAll(),
						localCreditBooks.getAll(),
						Promise.resolve(cachedYieldCalendar()),
						localMeta.get("financial-account-yields"),
						localLoanPayments.getAll(),
					]);
				const accountsAtRangeEnd = calculateFinancialAccountBalances(
					accountRecords.filter(item => !item.data.isHidden).map(item => item.data),
					[...transactions, ...loanAccountMovements(loanPaymentRows.map(row => row.data))],
					cashbackPurchases.flatMap(item => creditBookRewards(item.data)),
					holidays as import("./yield-calendar").YieldCalendar,
					rangeEnd,
					(yields as FinancialAccountYield[] | null) ?? [],
				);
				const dateKey = (value: Date | string) =>
					typeof value === "string" ? value.slice(0, 10) : getLocalDateKey(value);

				const recurrenceOccurrences = (await localRecurrenceOccurrences.getAll()).map(
					row => row.data,
				);
				const processedRecurrences = new Set([
					...recurrenceOccurrences.map(row => `${row.recurrenceId}:${row.date}`),
					...transactions
						.filter(row => row.recurrenceId)
						.map(
							row =>
								`${row.recurrenceId}:${row.recurrenceOccurrenceDate ?? row.date.slice(0, 10)}`,
						),
				]);
				const forecasts = [
					...recurrences
						.filter(
							item =>
								item.isActive &&
								isCashFlowRecurrence(item) &&
								!recurrenceNeedsConfiguration(item),
						)
						.flatMap(item => {
							let date = nextRecurrenceDate(item, shiftRecurrenceDate(getLocalDateKey(), 1));
							while (date && processedRecurrences.has(`${item.id}:${date}`))
								date = nextRecurrenceDate(item, shiftRecurrenceDate(date, 1));
							return date
								? [
										{
											amount: item.amount,
											date,
											direction:
												item.movement === "INCOME"
													? ("INCOME" as const)
													: ("EXPENSE" as const),
											id: `recurrence-${item.id}`,
											name: item.name,
											sourceId: item.id,
											type: "RECURRING" as const,
										},
									]
								: [];
						}),
					...loanPaymentRows
						.map(row => row.data)
						.filter(
							payment =>
								!payment.paidDate && payment.dueDate.slice(0, 10) > getLocalDateKey(now),
						)
						.flatMap(payment => {
							const loan = loans.find(item => item.id === payment.loanId);
							return loan
								? [
										{
											amount: payment.totalPaid,
											date: payment.dueDate.slice(0, 10),
											direction: "EXPENSE" as const,
											id: `loan-${payment.id}`,
											name: loan.lender,
											sourceId: loan.id,
											type: "LOAN" as const,
										},
									]
								: [];
						}),
					...transactions
						.filter(
							item =>
								(item.type === "INCOME" || item.type === "EXPENSE") &&
								item.date.slice(0, 10) > getLocalDateKey(now) &&
								!item.recurrenceId,
						)
						.map(item => ({
							amount: item.amount,
							date: item.date.slice(0, 10),
							direction: item.type as "INCOME" | "EXPENSE",
							id: `transaction-${item.id}`,
							name: item.description ?? "Movimentação",
							sourceId: item.id,
							type: "TRANSACTION" as const,
						})),
				].toSorted((left, right) => left.date.localeCompare(right.date));
				const creditCards = cards.map(card => {
					const cardStatements = statements.filter(statement => statement.creditCardId === card.id);
					const statement =
						cardStatements
							.toSorted((left, right) => left.dueDate.localeCompare(right.dueDate))
							.find(item => item.dueDate >= dateKey(now)) ?? cardStatements.at(-1);
					const used = roundMoney(
						cardStatements.reduce((sum, item) => sum + item.balanceAmount, 0),
						card.currency ?? "BRL",
					);
					return {
						availableLimit: Math.max(0, card.creditLimit - used),
						creditLimit: card.creditLimit,
						currency: card.currency ?? "BRL",
						excludeFromTotals: card.excludeFromTotals,
						financialAccountId: card.financialAccountId,
						id: card.id,
						institutionName:
							accounts.find(account => account.id === card.financialAccountId)?.institution
								?.name ?? null,
						name:
							accounts.find(account => account.id === card.financialAccountId)?.name ??
							card.accountName ??
							null,
						statement: statement
							? {
									balanceAmount: Math.max(0, statement.balanceAmount),
									dueDate: statement.dueDate.slice(0, 10),
									id: statement.id,
								}
							: null,
					};
				});
				try {
					const { getGuestDashboardFinancialContext } = await import("./dashboard-comparison");
					const financialContext = await getGuestDashboardFinancialContext(
						{
							endDate: dateKey(rangeEnd),
							periodsAfter: 0,
							periodsBefore: 0,
							startDate: dateKey(rangeStart),
						},
						dateKey(comparisonIntervals(rangeStart).at(-1)!.end),
					);
					const selectedMovements = financialContext.movements.filter(
						item => item.date >= rangeStart && item.date <= rangeEnd,
					);
					const totalFor = (type: "INCOME" | "EXPENSE", recurring = false) =>
						selectedMovements
							.filter(item => item.type === type)
							.reduce(
								(sum, item) =>
									sum +
									(recurring
										? (item.recurringAmount ?? (item.recurring ? item.amount : 0))
										: item.amount),
								0,
							);
					const initialDate = new Date(rangeStart);
					initialDate.setDate(initialDate.getDate() - 1);
					const period = {
						...financialContext.balanceAt(rangeEnd),
						cardExpenses: selectedMovements
							.filter(item => item.type === "EXPENSE" && item.cardPayment)
							.reduce((sum, item) => sum + item.amount, 0),
						endDate: dateKey(rangeEnd),
						expenses: totalFor("EXPENSE"),
						income: totalFor("INCOME"),
						initialBalance: financialContext.balanceAt(initialDate).endingBalance,
						net: totalFor("INCOME") - totalFor("EXPENSE"),
						recurringCardExpenses: selectedMovements
							.filter(item => item.type === "EXPENSE" && item.cardPayment)
							.reduce(
								(sum, item) =>
									sum + (item.recurringAmount ?? (item.recurring ? item.amount : 0)),
								0,
							),
						recurringExpenses: totalFor("EXPENSE", true),
						recurringIncome: totalFor("INCOME", true),
						startDate: dateKey(rangeStart),
					};
					const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
					const future = financialContext.movements.filter(
						item => dateKey(item.date) > getLocalDateKey() && item.date <= monthEnd,
					);
					const futureTotal = (type: "INCOME" | "EXPENSE", recurring = false) =>
						future
							.filter(item => item.type === type)
							.reduce(
								(sum, item) =>
									sum +
									(recurring
										? (item.recurringAmount ?? (item.recurring ? item.amount : 0))
										: item.amount),
								0,
							);
					const projectedCashFlowUntilMonthEnd = {
						expenses: futureTotal("EXPENSE"),
						income: futureTotal("INCOME"),
						net: futureTotal("INCOME") - futureTotal("EXPENSE"),
						recurringExpenses: futureTotal("EXPENSE", true),
						recurringIncome: futureTotal("INCOME", true),
					};
					const todayKey = getLocalDateKey();
					const accountShortfalls = financialContext.consolidation.forecastAvailable
						? accountShortfallsFor({
								accounts: financialContext.plannerAccounts
									.filter(account =>
										["CASH", "CHECKING", "INVESTMENT", "SAVINGS"].includes(account.type),
									)
									.map(account => ({
										balance: financialContext.money.convert(
											account.balance ?? 0,
											account.currency ?? "BRL",
											todayKey,
										),
										id: account.id,
									})),
								fallbackAccountId: accounts.find(
									account => account.isPrimary && !account.isHidden,
								)?.id,
								movements: financialContext.movements.map(item => ({
									amount: item.amount,
									date: dateKey(item.date),
									destinationAccountId: item.destinationAccountId,
									id: item.id,
									originAccountId: item.originAccountId,
									type: item.type,
									yieldIncome: item.yieldIncome,
								})),
								through: dateKey(monthEnd),
								today: todayKey,
							})
						: [];
					const { endingBalance: _, ...balanceBreakdown } = financialContext.balanceAt(rangeEnd);
					const forecastBalances = financialContext.balancesAt(rangeEnd);

					const debtRates = new Map<string, number>();
					const people = await Promise.all(
						debts.people.map(async person => {
							const denominations = new Map<string, number>();
							for (const event of person.events) {
								const source = event.currency ?? "BRL";
								denominations.set(
									source,
									(denominations.get(source) ?? 0) +
										(event.createdByMe ? event.effect : -event.effect),
								);
							}
							let balance = 0;
							for (const [source, amount] of denominations) {
								if (!amount) continue;
								let factor = source === financialContext.currency ? 1 : debtRates.get(source);
								if (factor == null) {
									factor = await guestRate(
										"latest",
										source,
										financialContext.currency,
									).catch(() => {
										throw new GuestConversionUnavailable(
											source,
											dateKey(now),
											financialContext.consolidation,
										);
									});
									debtRates.set(source, factor);
								}
								balance += amount * factor;
							}
							return {
								balance,
								direction: balance >= 0 ? ("OWED" as const) : ("OWES" as const),
								id: person.id,
								name: person.name,
							};
						}),
					);
					const owedToMe = people
						.filter(person => person.balance > 0)
						.reduce((sum, person) => sum + person.balance, 0);
					const iOwe = people
						.filter(person => person.balance < 0)
						.reduce((sum, person) => sum - person.balance, 0);
					const forecastCurrency = (
						row: Omit<Dashboard["forecasts"][number], "amount"> & {
							amount: string | number;
							sourceId: string;
						},
					) =>
						row.type === "CARD"
							? (cards.find(card => card.id === row.sourceId)?.currency ?? "BRL")
							: row.type === "LOAN"
								? (loans.find(loan => loan.id === row.sourceId)?.currency ?? "BRL")
								: row.type === "RECURRING"
									? (recurrences.find(item => item.id === row.sourceId)?.currency ?? "BRL")
									: (transactions.find(item => item.id === row.sourceId)?.bookingCurrency ??
										"BRL");
					return {
						accountShortfalls,
						accounts: accountsAtRangeEnd
							.filter(account =>
								["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(account.type),
							)
							.map(account => ({
								balance: forecastBalances.get(account.id) ?? 0,
								currency: primaryCurrency(account) ?? "BRL",
								id: account.id,
								institutionName: account.institution?.name ?? null,
								name: account.name,
								type: account.type as "CHECKING" | "CASH" | "SAVINGS" | "INVESTMENT",
							})),
						balanceBreakdown,
						consolidation: financialContext.consolidation,
						creditCards,
						currency: financialContext.currency,
						debts: {
							iOwe,
							net: owedToMe - iOwe,
							owedToMe,
							people: people.filter(person => person.balance !== 0),
						},
						forecasts: financialContext.consolidation.forecastAvailable
							? [
									...forecasts,
									...dashboardCardForecasts(
										financialContext.projectedStatements,
										creditCards,
										dateKey(now),
									),
								]
									.map(row => ({
										...row,
										amount: financialContext.money.convert(
											fiatAmount(row.amount, forecastCurrency(row)),
											forecastCurrency(row),
											row.date,
										),
									}))
									.toSorted((left, right) => left.date.localeCompare(right.date))
							: [],
						nativeAsOf: dateKey(rangeEnd),
						period,
						projectedCashFlowUntilMonthEnd: financialContext.consolidation.forecastAvailable
							? projectedCashFlowUntilMonthEnd
							: null,
						totalAvailableCredit: creditCards.reduce(
							(sum, card) =>
								sum +
								financialContext.money.convert(
									card.availableLimit,
									card.currency,
									getLocalDateKey(now),
								),
							0,
						),
					};
				} catch (error) {
					if (!(error instanceof GuestConversionUnavailable)) throw error;
					return {
						accountShortfalls: [],
						accounts: accounts
							.filter(account =>
								["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(account.type),
							)
							.map(account => ({
								balance: fiatAccountBalance(account),
								currency: primaryCurrency(account) ?? "BRL",
								id: account.id,
								institutionName: account.institution?.name ?? null,
								name: account.name,
								type: account.type as "CHECKING" | "CASH" | "SAVINGS" | "INVESTMENT",
							})),
						balanceBreakdown: null,
						consolidation: error.consolidation
							? { ...error.consolidation, unavailable: true }
							: {
									forecastAvailable: false,
									histories: [],
									method: "EXPONENTIAL_90_DAY_HALF_LIFE",
									publishedDates: {},
									unavailable: true,
								},
						creditCards,
						currency: activeCurrency(),
						debts: null,
						forecasts: [],
						nativeAsOf: dateKey(now),
						period: null,
						projectedCashFlowUntilMonthEnd: null,
						totalAvailableCredit: null,
					};
				}
			}

			return getDashboard({ query: dateRange }).then(result => result.data);
		},
		async getComparison(parameters: DashboardComparisonParameters): Promise<DashboardPeriod[]> {
			if (isGuestMode()) {
				const { getGuestDashboardComparison } = await import("./dashboard-comparison");
				return getGuestDashboardComparison(parameters);
			}

			return getDashboardComparison({ query: parameters }).then(result => result.data);
		},
	},

	// ============== DEBTS ==============
	debts: {
		async acceptInvitation(id: string, personId?: string): Promise<void> {
			if (isGuestMode()) throw new Error("Conecte sua conta para aceitar convites.");
			await postDebtsInvitationsByIdAccept({ body: { personId }, path: { id } }).then(
				result => result.data,
			);
		},
		async createOrigin(data: {
			amount: number;
			currency?: string;
			date?: null | string;
			debtSplit: DebtSplitInput;
			description?: string;
			dueDate?: string;
			isOwedToMe: boolean;
			/** Owner of a shared ledger the debt is created in; omitted for the user's own ledger. */
			ownerId?: string;
		}): Promise<void> {
			if (isGuestMode()) {
				const currency = data.currency ?? activeCurrency();
				const calculated = calculateDebtSplit(data.amount, data.debtSplit, currency);
				if (!calculated) throw new Error("O rateio da dívida não fecha com o valor total.");
				const people = await Promise.all(
					calculated.participants.map(async participant => {
						const person = await localDebtPeople.getById(participant.debtPersonId);
						if (!person) throw new Error("Pessoa não encontrada");
						return { amount: participant.amount, person: person.data };
					}),
				);
				const now = new Date().toISOString();
				await createLocalDebtOrigins(
					people.map(({ amount, person }) => ({
						amount,
						createdAt: now,
						currency,
						date: data.date ?? null,
						debtPersonId: person.id,
						description: data.description,
						dueDate: data.dueDate,
						effect: amount * (data.isOwedToMe ? 1 : -1),
						id: crypto.randomUUID(),
						kind: "ORIGIN",
						updatedAt: now,
					})),
				);
				return;
			}
			await postDebtsEvents({ body: { ...data, ownerId: data.ownerId || undefined } }).then(
				result => result.data,
			);
		},
		async createPerson(name: string): Promise<Pick<DebtPerson, "id" | "name">> {
			if (isGuestMode()) {
				const normalizedName = name.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
				const existing = (await localDebtPeople.getAll()).find(
					item => item.data.name.toLocaleLowerCase("pt-BR") === normalizedName,
				);
				if (existing) return existing.data;
				const person: DebtPerson = {
					accountEmail: null,
					balance: 0,
					connectionStatus: null,
					events: [],
					id: crypto.randomUUID(),
					isZaimuUser: false,
					name: name.trim().replace(/\s+/g, " "),
				};
				await localDebtPeople.put(person, person.id);
				return person;
			}
			return postDebtsPeople({ body: { name } }).then(result => result.data);
		},
		async declineInvitation(id: string): Promise<void> {
			if (isGuestMode()) throw new Error("Conecte sua conta para recusar convites.");
			await postDebtsInvitationsByIdDecline({ path: { id } }).then(result => result.data);
		},

		async deleteEvent(id: string, ownerId?: string): Promise<void> {
			if (isGuestMode()) {
				const row = await localDebtEvents.getById(id);
				if (row?.data.kind !== "ORIGIN")
					throw new Error("Exclua a movimentação financeira original.");
				await localDebtEvents.delete(id);
				return;
			}
			await deleteDebtsEventsByEventId({ path: { eventId: id }, query: { ownerId } }).then(
				result => result.data,
			);
		},
		async deletePerson(id: string): Promise<void> {
			if (isGuestMode()) {
				await localDebtPeople.delete(id);
				return;
			}
			await deleteDebtsPeopleById({ path: { id } }).then(result => result.data);
		},
		async getEventPage(
			personId: string,
			cursor?: null | string,
			limit = 50,
			ownerId?: string,
		): Promise<DebtEventPage> {
			if (!isGuestMode() && ownerId) {
				return getDebtsOwnersByOwnerIdPeopleByIdEvents({
					path: { id: personId, ownerId },
					query: { cursor: cursor ?? undefined, limit },
				}).then(result => result.data);
			}
			if (!isGuestMode()) {
				return getDebtsPeopleByIdEvents({
					path: { id: personId },
					query: { cursor: cursor ?? undefined, limit },
				}).then(result => result.data);
			}
			const person = (await this.getLedger()).people.find(item => item.id === personId);
			const events = person?.events ?? [];
			return localCursorPage(
				events,
				getUserId(),
				{ domain: "debt-events", personId },
				row => [row.date?.slice(0, 10) ?? "", row.id],
				{ cursor, limit },
			);
		},
		async getInvitationPreview(id: string, cursor?: string, limit = 50): Promise<DebtInvitationPreview> {
			if (isGuestMode()) throw new Error("Convite não encontrado.");

			return getDebtsInvitationsByIdPreview({ path: { id }, query: { cursor, limit } }).then(
				result => result.data,
			);
		},
		async getInvitations(): Promise<DebtInvitation[]> {
			if (isGuestMode()) return [];
			return getDebtsInvitations({}).then(result => result.data);
		},
		async getLedger(ownerId?: string): Promise<DebtLedger> {
			// Another account's ledger is shared data: it is never written to the local store.
			if (!isGuestMode() && ownerId) {
				const summary = await getDebtsOwnersByOwnerIdLedger({ path: { ownerId } }).then(
					result => result.data,
				);
				return { ...summary, people: summary.people.map(person => ({ ...person, events: [] })) };
			}
			if (!isGuestMode()) {
				const owner = getCurrentCacheIdentity();
				if (!owner) throw new Error("Identidade local indisponível.");
				const summary = await getDebts({}).then(result => result.data);
				const ledger: DebtLedger = {
					...summary,
					people: summary.people.map(person => ({ ...person, events: [] })),
				};
				cacheRemoteData(
					localDebtPeople.replaceSnapshot(
						ledger.people.map(person => ({
							data: person,
							localId: person.id,
							syncedAt: Date.now(),
						})),
						owner,
					),
				);
				return ledger;
			}
			const [storedPeople, storedDebts, storedTransactions, storedPurchases] = await Promise.all([
				localDebtPeople.getAll(),
				localDebtEvents.getAll(),
				localTransactions.getAll(),
				localCreditBooks.getAll(),
			]);
			const people = new Map<string, DebtPerson>(
				storedPeople.map(item => [item.data.id, { ...item.data, balance: 0, events: [] }]),
			);
			for (const row of storedDebts) {
				const event = row.data;
				if (event.deletedAt) continue;
				const person = people.get(event.debtPersonId);
				if (!person) continue;
				person.balance += event.effect;
				person.events.push({
					...event,
					createdByMe: true,
					createdByName: "Você",
					createdByUserId: getUserId(),
					time: null,
				});
			}
			for (const item of storedTransactions) {
				const transaction = item.data;
				if (!transaction.debtSplit || transaction.type === "TRANSFER") continue;
				for (const participant of transaction.debtSplit.participants) {
					const person = people.get(participant.debtPersonId);
					if (!person) continue;
					const effect = transaction.type === "INCOME" ? -participant.amount : participant.amount;
					person.balance += effect;
					person.events.push({
						amount: participant.amount,
						createdByMe: true,
						createdByName: "Você",
						createdByUserId: getUserId(),
						currency: transaction.bookingCurrency ?? "BRL",
						date: transaction.date,
						description: transaction.description,
						effect,
						id: `transaction:${transaction.id}:${participant.debtPersonId}`,
						kind: "TRANSACTION",
						time: transaction.time ?? null,
					});
				}
			}
			for (const item of storedPurchases) {
				const book = item.data;
				for (const purchase of book.purchases) {
					if (purchase.purchaseDate > getLocalDateKey() || !purchase.debtSplitRule) continue;
					const split = calculateDebtSplit(
						purchase.totalAmountCents / currencyScale(book.card.currency),
						purchase.debtSplitRule,
						book.card.currency,
					);
					if (!split) continue;
					const push = (
						id: string,
						date: string,
						description: string,
						amounts: number[],
						sign: number,
						time: string | null,
					) => {
						split.participants.forEach((participant, index) => {
							const person = people.get(participant.debtPersonId);
							const amount = amounts[index]! / currencyScale(book.card.currency);
							if (!person || !amount) return;
							const effect = sign * amount;
							person.balance += effect;
							person.events.push({
								amount,
								createdByMe: true,
								createdByName: "Você",
								createdByUserId: getUserId(),
								currency: book.card.currency ?? "BRL",
								date,
								description,
								effect,
								id: `purchase:${id}:${participant.debtPersonId}`,
								kind: "PURCHASE",
								time,
							});
						});
					};
					const amounts = split.participants.map(p => moneyCents(p.amount, 1, book.card.currency));
					push(purchase.id, purchase.purchaseDate, purchase.description, amounts, 1, purchase.time);
					let refunded = 0;
					for (const refund of book.refunds
						.filter(
							r =>
								r.purchaseId === purchase.id &&
								!r.deletedAt &&
								r.creditDate <= getLocalDateKey(),
						)
						.toSorted(
							(a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
						)) {
						const own = refund.debtSplitRule
							? calculateDebtSplit(
									refund.amountCents / currencyScale(book.card.currency),
									refund.debtSplitRule,
									book.card.currency ?? "BRL",
								)
							: null;
						// Own split: only the people it names, matched to the purchase participants by id.
						push(
							refund.id,
							refund.creditDate,
							`Reembolso - ${purchase.description}`,
							own
								? split.participants.map(participant =>
										moneyCents(
											own.participants.find(
												item => item.debtPersonId === participant.debtPersonId,
											)?.amount ?? 0,
											1,
											book.card.currency,
										),
									)
								: refundDebtAmounts(
										purchase.totalAmountCents,
										amounts,
										refunded,
										refund.amountCents,
									),
							-1,
							refund.time ?? null,
						);
						if (!own) refunded += refund.amountCents;
					}
				}
			}
			for (const person of people.values()) {
				const balances = new Map<string, number>();
				for (const event of person.events) {
					const currency = event.currency ?? "BRL";
					balances.set(currency, (balances.get(currency) ?? 0) + event.effect);
				}
				person.balances = [...balances].map(([currency, amount]) => ({ amount, currency }));
				person.balance = balances.get("BRL") ?? 0;
			}
			const totalsByCurrency = new Map<
				string,
				{ currency: string; iOwe: number; net: number; owedToMe: number }
			>();
			for (const person of people.values())
				for (const balance of person.balances ?? []) {
					const total = totalsByCurrency.get(balance.currency) ?? {
						currency: balance.currency,
						iOwe: 0,
						net: 0,
						owedToMe: 0,
					};
					total.net += balance.amount;
					if (balance.amount > 0) total.owedToMe += balance.amount;
					if (balance.amount < 0) total.iOwe -= balance.amount;
					totalsByCurrency.set(balance.currency, total);
				}
			const result = [...people.values()].map(person => ({
				...person,
				events: person.events.toSorted((left, right) => {
					if (left.date && right.date) {
						const dateComparison = right.date.localeCompare(left.date);
						if (dateComparison) return dateComparison;
					} else if (left.date) {
						return -1;
					} else if (right.date) {
						return 1;
					}
					return (left.description ?? "Lançamento manual").localeCompare(
						right.description ?? "Lançamento manual",
						"pt-BR",
						{ sensitivity: "base" },
					);
				}),
			}));
			return {
				people: result,
				totals: result.reduce(
					(totals, person) => {
						if (person.balance > 0) totals.owedToMe += person.balance;
						if (person.balance < 0) totals.iOwe += Math.abs(person.balance);
						totals.net += person.balance;
						return totals;
					},
					{ iOwe: 0, net: 0, owedToMe: 0 },
				),
				totalsByCurrency: [...totalsByCurrency.values()].sort((a, b) =>
					a.currency.localeCompare(b.currency),
				),
			};
		},
		async invitePerson(id: string, email: string): Promise<void> {
			if (isGuestMode()) throw new Error("Conecte sua conta para associar usuários Zaimu.");
			await postDebtsPeopleByIdInvite({ body: { email }, path: { id } }).then(result => result.data);
		},

		async updateOrigin(
			id: string,
			data: {
				amount: number;
				currency?: string;
				date?: null | string;
				description?: string;
				dueDate?: string;
				isOwedToMe: boolean;
				/** Owner of the shared ledger being edited; omitted for the user's own ledger. */
				ownerId?: string;
				/** Omitted when the debt was created by another account and keeps its person. */
				personId?: string;
			},
		): Promise<void> {
			if (isGuestMode()) {
				if (!data.personId) throw new Error("Origem não encontrada");
				const person = await localDebtPeople.getById(data.personId);
				const event = await localDebtEvents.getById(id);
				if (!person || !event || event.data.kind !== "ORIGIN")
					throw new Error("Origem não encontrada");
				const currency = event.data.currency ?? "BRL";
				if (data.currency && data.currency !== currency)
					throw new Error("Moeda do lançamento existente não pode ser alterada");
				toMinorUnits(data.amount, currency, 1);
				await localDebtEvents.put(
					{
						...event.data,
						amount: data.amount,
						date: data.date === undefined ? event.data.date : data.date,
						debtPersonId: person.data.id,
						description: data.description,
						dueDate: data.dueDate,
						effect: data.amount * (data.isOwedToMe ? 1 : -1),
						updatedAt: new Date().toISOString(),
					},
					id,
				);
				return;
			}
			await patchDebtsEventsByEventId({
				body: { ...data, ownerId: data.ownerId || undefined },
				path: { eventId: id },
			}).then(result => result.data);
		},
		async updatePerson(id: string, data: { accountEmail?: null | string; name: string }): Promise<void> {
			if (isGuestMode()) {
				const existing = await localDebtPeople.getById(id);
				if (!existing) throw new Error("Pessoa não encontrada.");
				await localDebtPeople.put({ ...existing.data, ...data }, id);
				return;
			}
			await patchDebtsPeopleById({ body: data, path: { id } }).then(result => result.data);
		},
	},
	financialInstitutions: {
		async delete(id: string): Promise<void> {
			if (isGuestMode()) {
				if ((await localLoans.getAll()).some(row => row.data.institutionId === id))
					throw new Error("Instituição possui empréstimos associados");
				const accounts = await localAccounts.getAll();
				await Promise.all(
					accounts
						.filter(item => item.data.institutionId === id)
						.map(item =>
							localAccounts.put(
								{
									...item.data,
									institution: null,
									institutionId: null,
									updatedAt: new Date().toISOString(),
								},
								item.localId,
							),
						),
				);
				return;
			}
			await deleteFinancialInstitutionsById({ path: { id } }).then(result => result.data);
		},
		async getAll(): Promise<FinancialInstitution[]> {
			const owner = getCurrentCacheIdentity();
			if (isGuestMode()) {
				const local = getLocalFinancialInstitutions(
					(await localAccounts.getAll()).map(item => item.data),
				);
				let catalog = (owner ? await localMeta.get("institution-catalog", owner) : undefined) as
					FinancialInstitution[] | undefined;
				try {
					catalog = await loanContractsApi.publicInstitutions();
					if (owner) await localMeta.set("institution-catalog", catalog, owner);
				} catch {
					/* Guest can use locally cached institutions offline. */
				}
				return [...new Map([...(catalog ?? []), ...local].map(row => [row.id, row])).values()].sort(
					(a, b) => a.name.localeCompare(b.name, "pt-BR"),
				);
			}
			const cached = owner
				? ((await localMeta.get("institution-catalog", owner)) as FinancialInstitution[] | undefined)
				: undefined;
			if (!navigator.onLine)
				return (
					cached ??
					getLocalFinancialInstitutions((await localAccounts.getAll()).map(item => item.data))
				);
			try {
				const rows = await getFinancialInstitutions({}).then(result => result.data);
				if (owner) await localMeta.set("institution-catalog", rows, owner);
				return rows;
			} catch (error) {
				if (isConnectivityError(error)) return cached ?? [];
				throw error;
			}
		},
		async update(
			id: string,
			data: {
				name?: string;
				currency?: string;
				operatingCountryCodes?: string[];
				creditStatementClosingInclusive?: boolean;
				creditInstallmentRemainderOnFirst?: boolean;
				creditRefundSameStatementPolicy?:
					import("@zaimu/finance/credit-refund").InstitutionRefundPolicy | null;
				creditRefundLaterStatementPolicy?:
					import("@zaimu/finance/credit-refund").InstitutionRefundPolicy | null;
				yieldPolicy?: Omit<import("./api").FinancialInstitutionYieldPolicy, "effectiveDate">;
			},
		): Promise<FinancialInstitution> {
			if (data.name !== undefined)
				throw new Error("O nome da instituição só pode ser alterado pela administração");
			if (isGuestMode()) {
				const accounts = await localAccounts.getAll();
				const institution = accounts.find(item => item.data.institutionId === id)?.data.institution;
				if (!institution) throw new Error("Instituição financeira não encontrada");
				const effectiveDate = new Date();
				effectiveDate.setDate(effectiveDate.getDate() + 1);
				const effectiveDateKey = effectiveDate.toISOString().slice(0, 10);
				const updated = {
					...institution,
					...(data.currency !== undefined && { currency: data.currency }),
					...(data.creditStatementClosingInclusive !== undefined && {
						creditStatementClosingInclusive: data.creditStatementClosingInclusive,
					}),
					...(data.creditInstallmentRemainderOnFirst !== undefined && {
						creditInstallmentRemainderOnFirst: data.creditInstallmentRemainderOnFirst,
					}),
					...(data.creditRefundSameStatementPolicy !== undefined && {
						creditRefundSameStatementPolicy: data.creditRefundSameStatementPolicy,
					}),
					...(data.creditRefundLaterStatementPolicy !== undefined && {
						creditRefundLaterStatementPolicy: data.creditRefundLaterStatementPolicy,
					}),
					...(data.yieldPolicy && {
						yieldPolicies: [
							...(institution.yieldPolicies ?? []).filter(
								policy => policy.effectiveDate.slice(0, 10) < effectiveDateKey,
							),
							{ ...data.yieldPolicy, effectiveDate: effectiveDateKey },
						],
					}),
				};
				await Promise.all(
					accounts
						.filter(item => item.data.institutionId === id)
						.map(item =>
							localAccounts.put(
								{ ...item.data, institution: updated, updatedAt: new Date().toISOString() },
								item.localId,
							),
						),
				);
				return updated;
			}
			if (!navigator.onLine) throw new Error("Propostas institucionais exigem conexão");
			if (data.yieldPolicy) {
				const profiles = await getFinancialInstitutionsByIdProfiles({ path: { id } }).then(
					result => result.data,
				);
				const profileId =
					data.yieldPolicy.profileId ?? profiles.find(profile => profile.isDefault)?.id;
				if (!profileId) throw new Error("Perfil Padrão indisponível");
				const date = new Date();
				date.setDate(date.getDate() + 1);
				await postFinancialInstitutionsByIdPolicies({
					body: {
						...data.yieldPolicy,
						accountType: data.yieldPolicy.accountType ?? undefined,
						countryCode: data.yieldPolicy.countryCode ?? undefined,
						effectiveDate:
							data.yieldPolicy.requestedEffectiveDate ?? date.toLocaleDateString("sv-SE"),
						effectiveUntil: data.yieldPolicy.effectiveUntil ?? undefined,
						profileId,
						rules: data.yieldPolicy.rules.map(rule => ({
							...rule,
							upToBalance: rule.upToBalance ?? null,
						})),
						yieldTaxIds: data.yieldPolicy.yieldTaxIds ?? undefined,
					},
					path: { id },
				}).then(result => result.data);
			} else {
				throw new Error("O nome da instituição só pode ser alterado pela administração");
			}
			showToast("Proposta enviada para revisão", "info");
			const institutions = await getFinancialInstitutions({}).then(result => result.data);
			const unchanged = institutions.find(institution => institution.id === id);
			if (!unchanged) throw new Error("Instituição indisponível");
			return unchanged;
		},
	},

	// ============== LOANS ==============
	loans: {
		async advance(
			id: string,
			count: number,
			advanceType: "FRONT" | "BACK",
			paidDate: string,
			financialAccountId?: string,
			accountAmount?: number,
			expectedPaymentId?: string,
		) {
			if (!isGuestMode())
				return postLoansByIdAdvance({
					body: {
						accountAmount,
						advanceType,
						expectedPaymentId,
						financialAccountId,
						installmentsToAdvance: count,
						paidDate,
					},
					path: { id },
				}).then(result => result.data);
			const owner = getCurrentCacheIdentity();
			if (!owner) throw new Error("Identidade indisponível");
			const loan = await localLoans.getById(id, owner);
			if (!loan || loan.data.needsPaymentReview)
				throw new Error("Revise pagamentos antigos antes de antecipar");
			const account = financialAccountId
				? await localAccounts.getById(financialAccountId, owner)
				: null;
			if (
				financialAccountId &&
				(!account || !["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(account.data.type))
			)
				throw new Error("Conta de pagamento indisponível");
			const rows = (await localLoanPayments.getAll(owner))
				.map(row => row.data)
				.filter(row => row.loanId === id && !row.paidDate)
				.sort((a, b) =>
					advanceType === "FRONT"
						? a.installmentNumber - b.installmentNumber
						: b.installmentNumber - a.installmentNumber,
				)
				.slice(0, count);
			if (expectedPaymentId && rows[0]?.id !== expectedPaymentId)
				throw new Error("Parcela mudou; abra pagamento novamente");
			const accountCurrency = primaryCurrency(account?.data) ?? (account ? "BRL" : null);
			const amounts = await loanAccountAmounts(
				rows.map(row => row.totalPaid),
				loan.data.currency ?? "BRL",
				accountCurrency,
				accountAmount,
				(from, to) => guestRate(paidDate, from, to),
			);
			return advanceLocalLoanInstallments(id, count, advanceType, paidDate, owner, {
				accountAmounts: Object.fromEntries(rows.map((row, index) => [row.id, amounts[index]!])),
				accountCurrency,
				financialAccountId,
			});
		},
		async create(draft: Omit<Loan, "id" | "userId">): Promise<Loan> {
			const data = withoutGuestOwner(draft);
			if (!data.institutionId) throw new Error("Selecione instituição financeira");
			const userId = getUserId();
			if (isGuestMode()) {
				const newLoan: Loan = {
					...data,
					currency: data.currency ?? activeCurrency(),
					id: crypto.randomUUID(),
					userId,
				};
				const payments = loanInstallments(newLoan).map(row => ({
					...row,
					id: crypto.randomUUID(),
					isAdvanced: false,
					loanId: newLoan.id,
				}));
				newLoan.installmentAmount = payments[0].totalPaid;
				await createLocalLoanWithPayments(newLoan, payments);
				return newLoan;
			}
			const loan = await postLoans({
				body: {
					...data,
					description: data.description ?? undefined,
					institutionId: data.institutionId,
				},
			}).then(result => result.data);
			cacheRemoteData(localLoans.put(loan, loan.id));
			return loan;
		},

		async delete(id: string): Promise<void> {
			if (isGuestMode()) {
				for (const row of await localLoanPayments.getAll())
					if (row.data.loanId === id) await localLoanPayments.delete(row.localId);
				await localLoans.delete(id);
				return;
			}
			await deleteLoansById({ path: { id } });
			cacheRemoteData(localLoans.delete(id));
		},

		async getAll(): Promise<Loan[]> {
			if (isGuestMode()) {
				const local = await localLoans.getAll();
				const payments = (await localLoanPayments.getAll()).map(row => row.data);
				return local.map(({ data }) => {
					if (data.contractBook) return { ...data, ...loanContractSummary(data.contractBook) };
					const rows = payments.filter(row => row.loanId === data.id);
					if (!rows.length || data.needsPaymentReview) return data;
					const paid = rows.filter(row => row.paidDate);
					return {
						...data,
						paidInstallments: paid.length,
						remainingInstallments: rows.filter(row => !row.paidDate).length,
						remainingPrincipal: rows
							.filter(row => !row.paidDate)
							.reduce((sum, row) => sum + row.principalPaid, 0),
						remainingTotal: rows
							.filter(row => !row.paidDate)
							.reduce((sum, row) => sum + row.totalPaid, 0),
						totalPaid: paid.reduce((sum, row) => sum + row.totalPaid, 0),
					};
				});
			}
			const owner = getCurrentCacheIdentity();
			if (!owner) throw new Error("Identidade local indisponível.");
			const loans = await getLoans({}).then(result => result.data);
			cacheRemoteData(
				localLoans.replaceSnapshot(
					loans.map(l => ({ data: l, localId: l.id, syncedAt: Date.now() })),
					owner,
				),
			);
			return loans;
		},
		async getEarlyPayoff(id: string) {
			if (!isGuestMode())
				return getLoansByIdEarlyPayoff({ path: { id }, query: { advanceType: "BACK" } }).then(
					result => result.data,
				);
			const loan = await localLoans.getById(id);
			if (!loan || loan.data.needsPaymentReview)
				throw new Error("Revise histórico antes de calcular quitação");
			const rows = (await localLoanPayments.getAll()).filter(
				row => row.data.loanId === id && !row.data.paidDate,
			);
			const principal = rows.reduce((sum, row) => sum + row.data.principalPaid, 0);
			return {
				currency: loan.data.currency ?? "BRL",
				savedInterest: rows.reduce((sum, row) => sum + row.data.interestPaid, 0),
				totalToPay: principal,
			};
		},
		async getNextPayment(id: string, advanceType: "FRONT" | "BACK"): Promise<LoanPayment | null> {
			if (!isGuestMode())
				return getLoansByIdNextPayment({ path: { id }, query: { advanceType } }).then(
					result => result.data,
				);
			const rows = (await localLoanPayments.getAll())
				.map(row => row.data)
				.filter(row => row.loanId === id && !row.paidDate)
				.sort((a, b) =>
					advanceType === "BACK"
						? b.installmentNumber - a.installmentNumber
						: a.installmentNumber - b.installmentNumber,
				);
			return rows[0] ?? null;
		},

		async getPaymentPage(
			id: string,
			options: { cursor?: string; limit?: number } = {},
		): Promise<LoanPaymentPage> {
			if (!isGuestMode()) {
				return getLoansByIdPayments({ path: { id }, query: options }).then(result => result.data);
			}
			if (!(await localLoans.getById(id))) throw new Error("Empréstimo não encontrado");
			const rows = (await localLoanPayments.getAll())
				.map(row => row.data)
				.filter(row => row.loanId === id)
				.toSorted((a, b) => a.installmentNumber - b.installmentNumber || a.id.localeCompare(b.id));
			let position = 0;
			if (options.cursor) {
				const cursor = JSON.parse(atob(options.cursor));
				if (cursor.owner !== getUserId() || cursor.loanId !== id || !Number.isInteger(cursor.number))
					throw new Error("Cursor inválido");
				position =
					rows.findIndex(row => row.id === cursor.id && row.installmentNumber === cursor.number) +
					1;
				if (!position) throw new Error("Cursor inválido");
			}
			const limit = options.limit ?? 50;
			if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Limite inválido");
			const items = rows.slice(position, position + limit);
			const hasMore = position + items.length < rows.length;
			const last = items.at(-1);
			return {
				hasMore,
				items,
				nextCursor:
					hasMore && last
						? btoa(
								JSON.stringify({
									id: last.id,
									loanId: id,
									number: last.installmentNumber,
									owner: getUserId(),
								}),
							)
						: null,
			};
		},

		async pay(
			id: string,
			number: number,
			paidDate: string,
			financialAccountId?: string,
			accountAmount?: number,
		): Promise<LoanPayment> {
			if (!isGuestMode())
				return postLoansByIdPaymentsByInstallmentNumberPay({
					body: {
						accountAmount,
						financialAccountId,
						paidDate,
					},
					path: { id, installmentNumber: String(number) },
				}).then(result => result.data);
			const owner = getCurrentCacheIdentity();
			if (!owner) throw new Error("Identidade indisponível");
			const loan = await localLoans.getById(id, owner);
			if (!loan || loan.data.needsPaymentReview)
				throw new Error("Revise pagamentos antigos antes de pagar");
			if (financialAccountId && !(await localAccounts.getById(financialAccountId, owner)))
				throw new Error("Conta não encontrada");
			if (!/^\d{4}-\d{2}-\d{2}$/.test(paidDate) || Number.isNaN(Date.parse(paidDate)))
				throw new Error("Data inválida");
			const account = financialAccountId
				? await localAccounts.getById(financialAccountId, owner)
				: null;
			if (account && !["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(account.data.type))
				throw new Error("Conta de pagamento indisponível");
			const payment = (await localLoanPayments.getAll(owner)).find(
				row => row.data.loanId === id && row.data.installmentNumber === number,
			)?.data;
			if (!payment) throw new Error("Parcela não encontrada");
			const accountCurrency = primaryCurrency(account?.data) ?? (account ? "BRL" : null);
			const [amount] = await loanAccountAmounts(
				[payment.totalPaid],
				payment.currency ?? loan.data.currency ?? "BRL",
				accountCurrency,
				accountAmount,
				(from, to) => guestRate(paidDate, from, to),
			);
			return payLocalLoanInstallment(id, number, paidDate, financialAccountId, owner, {
				accountAmounts: { [payment.id]: amount! },
				accountCurrency,
			});
		},
		async reviewLegacyPayments(id: string, paidDate: string, amortization: Loan["amortization"]) {
			if (!isGuestMode()) throw new Error("Revisão indisponível");
			await (
				await import("./upgrades/review-loan-payments")
			).reviewLocalLoanPayments(id, paidDate, amortization);
		},
	},
	networks: {
		async getAll(): Promise<GetCryptoNetworksResponse> {
			const owner = getCurrentCacheIdentity();
			const cached = owner
				? ((await localMeta.get("network-catalog", owner)) as GetCryptoNetworksResponse | undefined)
				: undefined;
			if (isGuestMode() || !navigator.onLine) return cached ?? [];
			try {
				const rows = await getCryptoNetworks({}).then(result => result.data);
				if (owner) await localMeta.set("network-catalog", rows, owner);
				return rows;
			} catch (error) {
				if (isConnectivityError(error)) return cached ?? [];
				throw error;
			}
		},
	},
	recurrences: recurrenceService,

	stores: {
		async create(name: string): Promise<Store> {
			if (isGuestMode()) {
				const normalizedName = name.normalize("NFKC").trim().replace(/\s+/gu, " ");
				if (!normalizedName) throw new Error("Informe o nome da loja");
				const existing = (await localStores.getAll()).find(
					row =>
						row.data.name
							.normalize("NFKC")
							.trim()
							.replace(/\s+/gu, " ")
							.toLocaleLowerCase("pt-BR") === normalizedName.toLocaleLowerCase("pt-BR"),
				);
				if (existing) return existing.data;
				name = normalizedName;
				const store: Store = { id: crypto.randomUUID(), name, userId: getUserId() };
				await localStores.put(store, store.id);
				return store;
			}
			const store = await postStores({ body: { name } }).then(result => result.data);
			cacheRemoteData(localStores.put(store, store.id));
			return store;
		},

		async getPage(options: CatalogPageOptions = {}): Promise<StorePage> {
			if (isGuestMode())
				return localCatalogPage(
					(await localStores.getAll()).map(row => row.data),
					getUserId(),
					"stores",
					options,
				);

			return getStores({ query: options }).then(result => result.data);
		},
	},

	// ============== SUBSCRIPTIONS ==============

	sync: {
		/**
		 * Clear all local data (useful when logging out)
		 */
		async clearLocalData(): Promise<void> {
			await clearAllLocalData();
		},

		/**
		 * Get the last sync timestamp
		 */
		async getLastSyncTime(): Promise<number | null> {
			const timestamp = await localMeta.get("lastSyncAt");
			return timestamp as number | null;
		},
		/**
		 * Sync local data with the server after logging in
		 * This uploads all local data and merges with server data
		 */
		async syncAll(): Promise<{ success: boolean; errors: string[] }> {
			const state = useAuthStore.getState();
			const owner = getCurrentCacheIdentity();
			if (!state.isAuthenticated || !owner?.startsWith("user:")) {
				return { errors: ["Usuário não autenticado"], success: false };
			}

			try {
				const database = await initLocalDb();
				const upgradeRecords = await requestResult(
					database
						.transaction("application-upgrade", "readonly")
						.objectStore("application-upgrade")
						.getAll(),
				);
				const pending = upgradeRecords.filter(row => row.ownerKey === owner && !row.resolved);
				if (pending.some(row => row.id.startsWith("mapping:")))
					await (
						await import("./upgrades/resolve-recurrence-ids")
					).resolveUpgradeRecurrenceIds(database, owner, ids =>
						postUpgradesRecurrenceIds({ body: { ids } }).then(result => result.data),
					);
				if (pending.some(row => row.id.startsWith("debt-proof:")))
					await (
						await import("./upgrades/resolve-debt-events")
					).resolveDebtEventUpgrade(database, owner, records =>
						postUpgradesDebtOrigins({ body: { records } }).then(result => result.data),
					);
				// Get all local data
				const [
					accounts,
					creditCards,
					creditCardStatements,
					creditBooks,
					transactions,
					loans,
					loanPayments,
					debts,
					debtPeople,
					yieldHolidays,
					yields,
				] = await Promise.all([
					localAccounts.getAll(owner),
					localCreditCards.getAll(owner),
					localCreditCardStatements.getAll(owner),
					localCreditBooks.getAll(owner),
					localTransactions.getAll(owner),
					localLoans.getAll(owner),
					localLoanPayments.getAll(owner),
					localDebtEvents.getAllWithTombstones(owner),
					localDebtPeople.getAllWithTombstones(owner),
					localMeta.get("financial-account-yield-holidays", owner),
					localMeta.get("financial-account-yields", owner),
				]);

				if (loans.some(row => row.data.needsPaymentReview))
					throw new Error("Revise pagamentos antigos de empréstimos antes de sincronizar.");
				const recurrences = await localRecurrences.getAll(owner);
				const monthlyBudgets = await localMonthlyBudgets.getAllWithTombstones(owner);
				const recurrenceOccurrences = await localRecurrenceOccurrences.getAll(owner);
				const recurrenceIds = new Set(recurrences.map(row => row.data.id));
				if (
					transactions.some(
						row => row.data.recurrenceId && !recurrenceIds.has(row.data.recurrenceId),
					) ||
					creditBooks.some(row =>
						row.data.purchases.some(
							purchase => purchase.recurrenceId && !recurrenceIds.has(purchase.recurrenceId),
						),
					)
				)
					throw new Error(
						"Referência de recorrência não resolvida. Corrija vínculo antes de sincronizar.",
					);
				// Send to server
				const response = await postSync({
					body: {
						creditBooks: creditBooks.map(row => ({
							...row.data,
							purchases: row.data.purchases.map(purchase => ({
								...purchase,
								installmentAmountsCents: [...purchase.installmentAmountsCents],
								// Kubb v5 types the request without the nulls the server may return for unplanned installments.
								installmentStatementDates: purchase.installmentStatementDates as
									{ dueDate: string; statementDate: string }[] | undefined,
								tags: [...purchase.tags],
							})),
						})),
						creditCardStatements: creditCardStatements.map(statement => statement.data),
						creditCards: creditCards.map(card => card.data),
						debtEvents: debts.map(row => ({
							...row.data,
							deletedAt: row.deleted
								? new Date(row.modifiedAt).toISOString()
								: row.data.deletedAt,
							updatedAt: new Date(row.modifiedAt).toISOString(),
						})),
						debtPeople: debtPeople.map(person => ({
							...person.data,
							hiddenAt: person.deleted ? new Date(person.modifiedAt).toISOString() : undefined,
						})),
						financialAccounts: accounts.map(a => ({
							...a.data,
							assets: a.data.assets.map(asset => ({
								...asset,
								networkId: asset.networkId ?? null,
							})),
							balance: a.data.pointsBalance ?? null,
						})),
						financialAccountYieldHolidays: [],
						financialAccountYields: ((yields as FinancialAccountYield[] | null) ?? []).filter(
							yieldEntry => yieldEntry.origin !== "SYSTEM",
						),
						loanPayments: loanPayments.map(row => row.data),
						loanScenarios: owner.startsWith("guest:")
							? (((await localMeta.get("loan-scenarios", owner)) as
									import("./api").SavedLoanScenario[] | undefined) ?? [])
							: [],
						loans: loans.map(l => l.data),
						monthlyBudgets: monthlyBudgets.map(row => ({
							...row.data,
							baseUpdatedAt:
								row.data.baseUpdatedAt ?? (row.syncedAt ? row.data.updatedAt : undefined),
							createdAt: row.data.createdAt ?? new Date(row.modifiedAt).toISOString(),
							deletedAt: row.deleted ? new Date(row.modifiedAt).toISOString() : null,
							updatedAt: new Date(row.modifiedAt).toISOString(),
						})),
						recurrenceOccurrences: recurrenceOccurrences.map(row => row.data),
						recurrences: recurrences.map(row => ({
							...row.data,
							currency: row.data.currency ?? activeCurrency(),
							debtSplit: row.data.debtSplit ? debtSplitToInput(row.data.debtSplit) : null,
							needsConfiguration: row.data.needsConfiguration ?? false,
							tags: row.data.tags ?? [],
						})),
						transactions: transactions.map(t => t.data),
					},
				}).then(result => result.data);

				await acknowledgeRecurrenceSync(
					recurrences,
					response.serverData.recurrences,
					recurrenceOccurrences,
					response.serverData.recurrenceOccurrences,
					owner,
				);
				// Update local with server data
				if (!response.syncResults.monthlyBudgets?.errors.length)
					await acknowledgeMonthlyBudgetSync(
						monthlyBudgets,
						response.serverData.monthlyBudgets,
						owner,
					);
				await Promise.all([
					localAccounts.replaceSnapshot(
						response.serverData.financialAccounts.map(a => ({
							data: normalizeAccountAssets(a),
							localId: a.id,
							syncedAt: Date.now(),
						})),
						owner,
					),
					localMeta.set(
						"financial-account-yield-holidays",
						response.serverData.financialAccountYieldHolidays,
						owner,
					),
					localMeta.set(
						"financial-account-yields",
						response.serverData.financialAccountYields,
						owner,
					),
					localCreditCards.replaceSnapshot(
						response.serverData.creditCards.map(card => ({
							data: {
								...card,
								currentStatement: null,
								limit: calculateCreditCardLimit(
									card,
									response.serverData.creditCardStatements.filter(
										statement => statement.creditCardId === card.id,
									),
								),
							},
							localId: card.id,
							syncedAt: Date.now(),
						})),
						owner,
					),
					localCreditCardStatements.replaceSnapshot(
						response.serverData.creditCardStatements.map(statement => ({
							data: statement,
							localId: statement.id,
							syncedAt: Date.now(),
						})),
						owner,
					),
					response.syncResults.creditBooks?.errors.length
						? Promise.resolve()
						: acknowledgeCreditBookSync(creditBooks, response.serverData.creditBooks, owner),

					localTransactions.replaceSnapshot(
						response.serverData.transactions.map(t => ({
							data: t,
							localId: t.id,
							syncedAt: Date.now(),
						})),
						owner,
					),
					localMeta.set("loan-scenarios", response.serverData.loanScenarios ?? [], owner),
					localLoanPayments.replaceSnapshot(
						response.serverData.loanPayments.map(data => ({
							data,
							localId: data.id,
							syncedAt: Date.now(),
						})),
						owner,
					),
					localLoans.replaceSnapshot(
						response.serverData.loans.map(l => ({
							data: l,
							localId: l.id,
							syncedAt: Date.now(),
						})),
						owner,
					),
					response.syncResults.debtEvents?.errors.length
						? Promise.resolve()
						: acknowledgeDebtEventSync(debts, response.serverData.debtEvents, owner),
					localDebtPeople.replaceSnapshot(
						response.serverData.debtPeople.map(person => ({
							data: person,
							localId: person.id,
							syncedAt: Date.now(),
						})),
						owner,
					),
				]);

				// Save sync timestamp
				await localMeta.set("lastSyncAt", Date.now(), owner);

				// Collect errors
				const errors: string[] = [];
				for (const [_, result] of Object.entries(response.syncResults)) {
					errors.push(...result.errors);
				}

				return { errors, success: errors.length === 0 };
			} catch (error) {
				return {
					errors: [error instanceof Error ? error.message : "Falha na sincronização"],
					success: false,
				};
			}
		},
	},

	// ============== TAGS ==============
	tags: {
		async getPage(options: CatalogPageOptions = {}): Promise<TagPage> {
			if (isGuestMode()) return localTagPage(await localTagTexts(), getUserId(), options);

			return getTags({ query: options }).then(result => result.data);
		},
	},

	transactionImports: {
		async acceptTransferSuggestion(importId: string, itemId: string, counterpartItemId: string) {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");
			return postTransactionImportsByIdItemsByItemIdTransferSuggestionsByCounterpartItemIdAccept({
				path: { counterpartItemId, id: importId, itemId },
			}).then(result => result.data);
		},
		async approve(id: string): Promise<{ created: number; finished: boolean }> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");
			return postTransactionImportsByIdApprove({ path: { id } }).then(result => result.data);
		},
		async approveDay(importId: string, date: string): Promise<TransactionImportApproval> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");
			return postTransactionImportsByIdDaysByDateApprove({ path: { date, id: importId } }).then(
				result => result.data,
			);
		},
		async approveItem(
			importId: string,
			itemId: string,
			data?: { recurrence: { recurrenceId: string; date: string } },
		): Promise<TransactionImportApproval> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");
			return postTransactionImportsByIdItemsByItemIdApprove({
				body: data ?? {},
				path: { id: importId, itemId },
				...(data ? { authenticated: true, batch: false, responseType: "json" } : undefined),
			}).then(result => result.data);
		},

		async create({
			file,
			financialAccountId,
			provider,
		}: {
			file: File;
			financialAccountId: string;
			provider: Exclude<TransactionImport["provider"], "GENERIC">;
		}): Promise<TransactionImportCreateResult> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");
			const uploadFile = await prepareUploadFile(file);
			return postTransactionImports({ body: { file: uploadFile, financialAccountId, provider } }).then(
				result => result.data,
			);
		},
		async createBatch(data: {
			files: File[];
			financialAccountId: string;
			provider: Exclude<TransactionImport["provider"], "GENERIC">;
			onAccepted?: (batchId: string, fileNames: string[]) => void;
			onProgress?: (progress: ImportProgress) => void;
		}) {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar arquivos.");
			const files = await Promise.all(data.files.map(file => prepareUploadFile(file)));
			return resumeImportBatch(
				`${getCurrentCacheIdentity()}:Transaction:${data.financialAccountId}:${data.files.map(file => `${file.name}:${file.size}:${file.lastModified}`).join("|")}`,
				() =>
					postTransactionImportsBatch({
						body: {
							files,
							financialAccountId: data.financialAccountId,
							provider: data.provider as Exclude<typeof data.provider, "BANK_SYNC">,
						},
					}).then(result => result.data),
				batchId => {
					data.onAccepted?.(
						batchId,
						data.files.map(file => file.name),
					);
					return dataService.transactionImports.waitForBatch(batchId, data.onProgress);
				},
			);
		},
		async delete(id: string): Promise<void> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");
			await deleteTransactionImportsById({ path: { id } }).then(result => result.data);
		},
		async get(id: string, cursor?: string): Promise<TransactionImport> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");

			return getTransactionImportsById({ path: { id }, query: { cursor } }).then(result => result.data);
		},
		async getPending(): Promise<TransactionImportSummary[]> {
			if (isGuestMode()) return [];
			return getTransactionImports({}).then(result => result.data);
		},
		async reconcileItem(
			importId: string,
			itemId: string,
			data: {
				duplicateId: string;
				duplicateSource: "IMPORT_ITEM" | "TRANSACTION";
				sources: Record<string, "duplicate" | "imported">;
			},
		): Promise<TransactionImportItems> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");
			return postTransactionImportsByIdItemsByItemIdReconcile({
				body: data,
				path: { id: importId, itemId },
			}).then(result => result.data);
		},
		async rejectTransferSuggestion(importId: string, itemId: string, counterpartItemId: string) {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");
			return postTransactionImportsByIdItemsByItemIdTransferSuggestionsByCounterpartItemIdReject({
				path: { counterpartItemId, id: importId, itemId },
			}).then(result => result.data);
		},
		async updateItem(
			importId: string,
			itemId: string,
			data: Partial<
				Omit<
					Pick<
						TransactionImportItem,
						| "amount"
						| "date"
						| "debtSplit"
						| "description"
						| "destinationAmount"
						| "destinationFinancialAccountId"
						| "fees"
						| "isDuplicateIgnored"
						| "isHidden"
						| "isSelected"
						| "originFinancialAccountId"
						| "storeName"
						| "tags"
						| "time"
						| "type"
					>,
					"debtSplit"
				> & { debtSplit?: DebtSplitInput | null }
			>,
		): Promise<TransactionImportItems> {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar extratos.");
			if (data.type === "REFUND")
				throw new Error("Reembolsos não são aceitos nesta edição de importação");
			return patchTransactionImportsByIdItemsByItemId({
				body: {
					...data,
					fees: data.fees?.map(fee => ({ ...fee, amount: Number(fee.amount) })),
					type: data.type,
				},
				path: { id: importId, itemId },
			}).then(result => result.data);
		},
		/** Follows a batch the API already accepted (used to resume after the app restarted). */
		waitForBatch(batchId: string, onProgress?: (progress: ImportProgress) => void) {
			if (isGuestMode()) throw new Error("Conecte sua conta para importar arquivos.");
			return waitForImportBatch(
				batchId,
				() => getTransactionImportsBatchByBatchId({ path: { batchId } }).then(result => result.data),
				onProgress,
			);
		},
	},

	// ============== TRANSACTIONS ==============
	transactions: {
		async acceptTransferSuggestion(id: string, counterpartId: string): Promise<{ success: true }> {
			if (isGuestMode()) throw new Error("Conecte sua conta para combinar transferências.");
			return postTransactionsByIdTransferSuggestionsByCounterpartIdAccept({
				path: { counterpartId: id, id: counterpartId },
			}).then(result => result.data);
		},
		async create(
			data: Omit<Transaction, "createdAt" | "debtSplit" | "id"> & {
				debtSplit?: DebtSplitInput;
				matchDebtEventId?: string;
			},
		): Promise<Transaction> {
			if (isGuestMode()) {
				const targetId =
					data.type === "INCOME"
						? data.destinationFinancialAccountId
						: data.originFinancialAccountId;
				const account = targetId ? (await localAccounts.getById(targetId))?.data : undefined;
				const money = await convertLocalMoney(
					data.amount,
					data.date,
					data.currency ?? primaryCurrency(account) ?? activeCurrency(),
					data.bookingCurrency ?? data.currency ?? primaryCurrency(account) ?? activeCurrency(),
					data.fees ?? [],
				);
				const destination = data.destinationFinancialAccountId
					? (await localAccounts.getById(data.destinationFinancialAccountId))?.data
					: undefined;
				const card = data.paymentCreditCardId
					? (await localCreditCards.getById(data.paymentCreditCardId))?.data
					: undefined;
				const sides = await resolveTransactionMoneySides(
					{
						amount: money.amount,
						currency: money.bookingCurrency,
						destinationAmount: data.destinationAmount,
						destinationCurrency: destination
							? (data.destinationCurrency ?? money.bookingCurrency)
							: undefined,
						paymentAmount: data.paymentAmount,
						paymentCurrency: card?.currency,
					},
					(from, to) => guestRate(data.date, from, to),
				);
				if (isCryptoAsset(money.bookingCurrency) && (data.debtSplit || data.recurrenceId))
					throw new Error(
						"Divisão de dívida e recorrência crypto ainda não são suportadas no modo visitante",
					);
				data = {
					...data,
					...money,
					...sides,
					debtSplit: await convertFixedSplitAtDate(
						data.debtSplit,
						data.date,
						money.currency,
						money.bookingCurrency,
						(date, from, to) => guestRate(String(date), from, to),
					),
				};
				const { debtSplit: explicitDebtSplit, matchDebtEventId: _, ...localData } = data;
				const recurrenceOccurrenceDate = data.recurrenceId
					? (data.recurrenceOccurrenceDate ?? data.date)
					: undefined;
				if (recurrenceOccurrenceDate) {
					const existing = (
						await getByRecurrenceId<Transaction>("transactions", data.recurrenceId!)
					).find(item => item.data.recurrenceOccurrenceDate === recurrenceOccurrenceDate);
					if (existing) return existing.data;
				}
				const hasExplicitTags = data.tags !== undefined;
				const linkedRecurrence = data.recurrenceId
					? (await localRecurrences.getById(data.recurrenceId))?.data
					: undefined;
				const debtSplit = explicitDebtSplit
					? await hydrateLocalDebtSplit(
							fiatAmount(data.amount, money.bookingCurrency),
							explicitDebtSplit,
							money.bookingCurrency,
						)
					: linkedRecurrence && "debtSplit" in linkedRecurrence
						? linkedRecurrence.debtSplit
						: undefined;
				const tags = validateTags(hasExplicitTags ? data.tags : linkedRecurrence?.tags);
				const newTransaction: Transaction = {
					...localData,
					createdAt: new Date().toISOString(),
					debtSplit,
					id: crypto.randomUUID(),
					recurrenceOccurrenceDate,
					tags,
					time: data.time === undefined ? getCurrentLocalTime() : data.time,
				};
				await localTransactions.put(newTransaction, newTransaction.id);
				return newTransaction;
			}
			if (data.type === "REFUND")
				throw new Error("Use o fluxo de reembolso para registrar esta operação");
			const transaction = await postTransactions({
				body: {
					...data,
					amount: String(data.amount),
					destinationAmount:
						data.destinationAmount == null ? undefined : String(data.destinationAmount),
					destinationCurrency: data.destinationCurrency ?? undefined,
					destinationFinancialAccountId: data.destinationFinancialAccountId ?? undefined,
					fees: data.fees?.map(fee => ({ ...fee, amount: String(fee.amount) })),
					originFinancialAccountId: data.originFinancialAccountId ?? undefined,
					paymentAmount: data.paymentAmount == null ? undefined : String(data.paymentAmount),
					paymentCreditCardId: data.paymentCreditCardId ?? undefined,
					recurrenceId: data.recurrenceId ?? undefined,
					recurrenceOccurrenceDate: data.recurrenceOccurrenceDate ?? undefined,
					storeName: data.storeName ?? undefined,
					type: data.type,
				},
			}).then(result => result.data);
			cacheRemoteData(localTransactions.put(transaction, transaction.id));
			return transaction;
		},

		async delete(id: string): Promise<void> {
			if (isGuestMode()) {
				await localTransactions.delete(id);
				return;
			}
			await deleteTransactionsById({ path: { id } }).then(result => result.data);
			cacheRemoteData(localTransactions.delete(id));
		},
		async getAll(
			params?: {
				endDate?: string;
				financialAccountId?: string;
				limit?: number;
				offset?: number;
				search?: string;
				source?: NonNullable<Transaction["source"]>;
				startDate?: string;
				tag?: string;
				type?: Transaction["type"];
				visibility?: "hidden" | "visible";
			},
			preloaded?: {
				accounts?: Awaited<ReturnType<typeof localAccounts.getAll>>;
				transactions?: Awaited<ReturnType<typeof localTransactions.getAll>>;
			},
		): Promise<Transaction[]> {
			if (isGuestMode()) {
				const [local, storedPurchases, storedStatements, storedCards, storedAccounts] =
					await Promise.all([
						preloaded?.transactions ?? localTransactions.getAll(),
						localCreditBooks.getAll(),
						localCreditCardStatements.getAll(),
						localCreditCards.getAll(),
						preloaded?.accounts ?? localAccounts.getAll(),
					]);
				const statements = new Map(storedStatements.map(item => [item.data.id, item.data]));
				const cards = new Map(storedCards.map(item => [item.data.id, item.data]));
				const accounts = new Map(storedAccounts.map(item => [item.data.id, item.data]));
				const flattened = storedPurchases.flatMap(item =>
					creditBookConsumption(item.data).map(toPurchasePresentation),
				);
				const refundedPurchaseIds = new Set(
					flattened.flatMap(p => (p.refundOfPurchaseId ? [p.refundOfPurchaseId] : [])),
				);
				const purchases: Transaction[] = flattened
					.filter(
						p =>
							p.currentInstallment === 1 &&
							(!params?.type || params.type === (p.isRefund ? "REFUND" : "EXPENSE")),
					)
					.flatMap(p => {
						const statement = statements.get(p.statementId);
						const card = cards.get(p.creditCardId ?? statement?.creditCardId ?? "");
						if (!card) return [];
						const tags = p.tags ?? [];
						return [
							{
								...p,
								amount: Math.abs(p.totalAmount),
								createdAt: p.purchaseDate,
								date: p.purchaseDate,
								debtSplit: null,
								hasRefund: !p.isRefund && refundedPurchaseIds.has(p.id),
								originFinancialAccountId: card.financialAccountId,
								originName: card.accountName ?? "Cartão de crédito",
								source: "CREDIT_CARD" as const,
								sourceName: card.accountName ?? "Cartão de crédito",
								tags,
								type: (p.isRefund ? "REFUND" : "EXPENSE") as "REFUND" | "EXPENSE",
							} as Transaction,
						];
					});
				let transactions = [
					...local.map(item => {
						const originAccount = item.data.originFinancialAccountId
							? accounts.get(item.data.originFinancialAccountId)
							: undefined;
						const destinationAccount = item.data.destinationFinancialAccountId
							? accounts.get(item.data.destinationFinancialAccountId)
							: undefined;
						const originName = originAccount?.name || originAccount?.institution?.name;
						const destinationName =
							destinationAccount?.name || destinationAccount?.institution?.name;
						const paymentAccount =
							item.data.type === "INCOME" ? destinationAccount : originAccount;
						const paymentCard = item.data.paymentCreditCardId
							? cards.get(item.data.paymentCreditCardId)
							: undefined;
						const paymentCycle = paymentCard
							? paymentStatement(
									[...statements.values()].filter(
										statement => statement.creditCardId === paymentCard.id,
									),
									item.data.date,
								)
							: undefined;

						return {
							...item.data,
							creditCardName: paymentCard?.accountName,
							creditCardStatementDate: paymentCycle?.statementDate,
							destinationAccountRewardsKind: destinationAccount?.rewardsAccount?.kind,
							destinationAccountType: destinationAccount?.type,
							destinationName,
							originAccountRewardsKind: originAccount?.rewardsAccount?.kind,
							originAccountType: originAccount?.type,
							originName,
							source:
								item.data.type !== "TRANSFER" &&
								paymentAccount?.type === "CREDIT_CARD" &&
								!item.data.recurrenceId
									? ("CREDIT_CARD" as const)
									: ("FINANCIAL_ACCOUNT" as const),
							sourceName: item.data.type === "INCOME" ? destinationName : originName,
						};
					}),
					...purchases,
				];

				// Apply filters locally
				if (params?.startDate) {
					transactions = transactions.filter(t => t.date >= params.startDate!);
				}
				if (params?.endDate) {
					transactions = transactions.filter(t => t.date <= params.endDate!);
				}
				if (params?.type) {
					transactions = transactions.filter(t => t.type === params.type);
				}
				if (params?.tag) {
					const tag = normalizeTag(params.tag);
					transactions = transactions.filter(t => (t.tags ?? []).includes(tag));
				}
				if (params?.financialAccountId) {
					transactions = transactions.filter(
						t =>
							t.originFinancialAccountId === params.financialAccountId ||
							t.destinationFinancialAccountId === params.financialAccountId,
					);
				}
				if (params?.source) transactions = transactions.filter(t => t.source === params.source);
				if (params?.visibility === "hidden") transactions = transactions.filter(t => t.isHidden);
				if (params?.visibility === "visible") transactions = transactions.filter(t => !t.isHidden);
				if (params?.search) {
					const search = normalizeTransactionSearch(params.search);
					transactions = transactions.filter(transaction =>
						getTransactionSearchText(transaction).includes(search),
					);
				}

				transactions = sortTransactionsByMostRecent(transactions);

				// Apply pagination
				if (params?.offset) {
					transactions = transactions.slice(params.offset);
				}
				if (params?.limit) {
					transactions = transactions.slice(0, params.limit);
				}

				return transactions;
			}

			throw new Error("Leitura integral disponível somente no modo convidado; use getDailyPage");
		},
		async getDailyPage(params: {
			cursor?: string;
			endDate?: string;
			financialAccountId?: string;
			limit?: number;
			search?: string;
			source?: NonNullable<Transaction["source"]>;
			startDate?: string;
			tag?: string;
			type?: Transaction["type"];
			visibility?: "hidden" | "visible";
		}): Promise<{
			days: Array<{
				date: string;
				endingBalance: number;
				accountEndingBalances?: Array<{
					financialAccountId: string;
					currency: string;
					amount: string | number;
					networkId?: string | null;
				}>;
				endingBalances?: Array<{
					currency: string;
					amount: string | number;
					networkId?: string | null;
				}>;
				transactions: Transaction[];
			}>;
			hasMore: boolean;
			nextCursor: null | string;
		}> {
			if (isGuestMode()) {
				const { cursor: _cursor, limit: _limit, ...filters } = params;
				const [accounts, transactions] = await Promise.all([
					localAccounts.getAll(),
					localTransactions.getAll(),
				]);
				const page = guestTransactionPage(
					await this.getAll(filters, { accounts, transactions }),
					getUserId(),
					params,
				);
				const dates = transactionPageDates(
					page.items.map(row => row.date.slice(0, 10)),
					params,
				);
				const [holidays, yields, loanPayments] = await Promise.all([
					Promise.resolve(cachedYieldCalendar()),
					localMeta.get("financial-account-yields"),
					localLoanPayments.getAll(),
				]);
				const movements = [
					...transactions.map(row => row.data),
					...loanAccountMovements(loanPayments.map(row => row.data)),
				];
				return {
					days: dates.map(date => {
						const balances = calculateFinancialAccountBalances(
							accounts.map(row => row.data),
							movements,
							[],
							holidays,
							new Date(`${date}T12:00:00`),
							(yields ?? []) as FinancialAccountYield[],
						);
						const endingBalances = groupAccountAssets(balances);
						return {
							accountEndingBalances: balances.flatMap(account =>
								account.assets.map(asset => ({
									amount: asset.balance,
									currency: asset.assetCode,
									financialAccountId: account.id,
									networkId: asset.networkId ?? null,
								})),
							),
							date,
							endingBalance: Number(
								endingBalances.find(position => position.currency === "BRL")?.amount ?? 0,
							),
							endingBalances,
							transactions: page.items.filter(row => row.date.slice(0, 10) === date),
						};
					}),
					hasMore: page.hasMore,
					nextCursor: page.nextCursor,
				};
			}

			return getTransactions({ query: params }).then(result => result.data);
		},
		async getDetail(id: string): Promise<Transaction> {
			if (!isGuestMode()) return getTransactionsById({ path: { id } }).then(result => result.data);
			const row = await localTransactions.getById(id);
			if (!row) throw new Error("Transação não encontrada");
			return row.data;
		},
		async getTransferSuggestions(): Promise<
			Array<{ counterpart: Transaction; transaction: Transaction }>
		> {
			if (isGuestMode()) return [];
			return getTransactionsTransferSuggestions({}).then(result => result.data);
		},
		async rejectTransferSuggestion(id: string, counterpartId: string): Promise<{ success: true }> {
			if (isGuestMode()) throw new Error("Conecte sua conta para ignorar sugestões de transferência.");
			return postTransactionsByIdTransferSuggestionsByCounterpartIdReject({
				path: { counterpartId: id, id: counterpartId },
			}).then(result => result.data);
		},

		async update(
			id: string,
			data: Omit<Partial<Transaction>, "paymentCreditCardId" | "debtSplit" | "storeName"> & {
				paymentCreditCardId?: string | null;
				debtSplit?: DebtSplitInput | null;
				storeName?: string | null;
			},
		): Promise<Transaction> {
			if (isGuestMode()) {
				const { paymentCreditCardId, debtSplit: debtSplitInput, ...transactionChanges } = data;
				const existing = await localTransactions.getById(id);
				if (!existing) throw new Error("Transação não encontrada");

				const merged = { ...existing.data, ...data };
				const targetId =
					merged.type === "INCOME"
						? merged.destinationFinancialAccountId
						: merged.originFinancialAccountId;
				const account = targetId ? (await localAccounts.getById(targetId))?.data : undefined;
				const moneyChanged = [
					"amount",
					"currency",
					"date",
					"fees",
					"originFinancialAccountId",
					"destinationFinancialAccountId",
					"type",
				].some(key => key in data);
				const money = moneyChanged
					? await convertLocalMoney(
							data.amount ?? existing.data.originalAmount ?? existing.data.amount,
							merged.date,
							merged.currency ?? primaryCurrency(account) ?? activeCurrency(),
							merged.bookingCurrency ??
								merged.currency ??
								primaryCurrency(account) ??
								activeCurrency(),
							merged.fees ?? [],
						)
					: {
							amount: existing.data.amount,
							bookingCurrency:
								existing.data.bookingCurrency ?? primaryCurrency(account) ?? "BRL",
						};
				const destination = merged.destinationFinancialAccountId
					? (await localAccounts.getById(merged.destinationFinancialAccountId))?.data
					: undefined;
				const card = merged.paymentCreditCardId
					? (await localCreditCards.getById(merged.paymentCreditCardId))?.data
					: undefined;
				const sides = await resolveTransactionMoneySides(
					{
						amount: money.amount,
						currency: money.bookingCurrency,
						destinationAmount:
							data.destinationAmount ??
							(!moneyChanged && data.destinationFinancialAccountId === undefined
								? existing.data.destinationAmount
								: undefined),
						destinationCurrency: destination
							? (data.destinationCurrency ??
								merged.destinationCurrency ??
								money.bookingCurrency)
							: undefined,
						paymentAmount:
							data.paymentAmount ??
							(!moneyChanged && data.paymentCreditCardId === undefined
								? existing.data.paymentAmount
								: undefined),
						paymentCurrency: card?.currency,
					},
					(from, to) => guestRate(merged.date, from, to),
				);
				if (
					isCryptoAsset(money.bookingCurrency) &&
					(debtSplitInput || merged.debtSplit || merged.recurrenceId)
				)
					throw new Error(
						"Divisão de dívida e recorrência crypto ainda não são suportadas no modo visitante",
					);
				const updated: Transaction = {
					...existing.data,
					...transactionChanges,
					...money,
					...sides,
					...(paymentCreditCardId !== undefined && {
						paymentCreditCardId: paymentCreditCardId ?? undefined,
					}),
					...(debtSplitInput !== undefined && {
						debtSplit: await hydrateLocalDebtSplit(
							debtSplitInput ? fiatAmount(money.amount, money.bookingCurrency) : 0,
							await convertFixedSplitAtDate(
								debtSplitInput,
								merged.date,
								merged.currency ?? money.bookingCurrency,
								money.bookingCurrency,
								(date, from, to) => guestRate(String(date), from, to),
							),
							money.bookingCurrency,
						),
					}),
				};
				await localTransactions.put(updated, id);
				return updated;
			}
			if (data.type === "REFUND") throw new Error("Use o fluxo de reembolso para editar esta operação");
			const transaction = await patchTransactionsById({
				body: {
					...data,
					amount: data.amount == null ? undefined : String(data.amount),
					destinationAmount:
						data.destinationAmount == null ? undefined : String(data.destinationAmount),
					destinationCurrency: data.destinationCurrency ?? undefined,
					fees: data.fees?.map(fee => ({ ...fee, amount: String(fee.amount) })),
					paymentAmount: data.paymentAmount == null ? undefined : String(data.paymentAmount),
					type: data.type,
				},
				path: { id },
			}).then(result => result.data);
			cacheRemoteData(localTransactions.put(transaction, transaction.id));
			return transaction;
		},
	},
};
