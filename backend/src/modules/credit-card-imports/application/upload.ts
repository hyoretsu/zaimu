import {
	type CreditBook,
	materializeBookInstallments,
	synchronizeImportedStatementDates,
} from "@zaimu/finance/credit-book";
import { statementEntryKind } from "@zaimu/finance/credit-card";
import { distributePurchaseCents } from "@zaimu/finance/credit-purchase";
import { hasMatchingInstallmentSum } from "@zaimu/finance/credit-refund";
import { importedAnticipation, withoutImportedAnticipation } from "@zaimu/finance/imported-anticipation";
import type { ParsedCreditCardStatement } from "@zaimu/finance/statement-parsing/credit-card-statement-parser";
import { format } from "date-fns";
import { t } from "elysia";
import { type CreditReadRow, readCreditEntries } from "~/modules/creditCards/application/credit-entry-reader";
import {
	loadCreditBook,
	normalizeBookStatements,
	saveCreditBook,
} from "~/modules/creditCards/application/normalized-credit-book";
import { copySplitToImportItem } from "~/modules/debts/application/debt-splits";
import {
	getTagsByEntity,
	replaceEntityTags,
	tagEntityType,
} from "~/modules/tags/application/tag-assignments";
import { createCreditCardBatch } from "~/modules/transaction-imports/application/import-batches";
import { userFinancialDate } from "~/shared/application/financial-date";
import { HttpException } from "~/shared/errors";
import {
	db,
	executeRaw,
	executeStatement,
	queryRaw,
	queryRows,
	withRawTransaction,
} from "~/shared/infra/sql";
import { combineAnticipationRefunds } from "../domain/anticipation-refunds";
import { confirmedImportRoots } from "../domain/confirmed-import-roots";
import { assignCreditCardPurchaseExternalIds } from "../domain/credit-card-import-identity";
import { existingImportRoots } from "../domain/existing-import-roots";
import { existingPurchaseImportValues } from "../domain/existing-purchase-import-values";
import { filterZeroValuePurchases } from "../domain/filter-zero-value-purchases";
import { withFinancingSource, withFinancingTarget } from "../domain/financing-source-reference";
import { resolvePlaceholderOriginals } from "../domain/placeholder-originals";
import {
	resolveImportStatementDates,
	synchronizeNextImportedStatement,
} from "../domain/resolve-import-statement-dates";
import { findPendingImport, selectNewImportPurchases } from "../domain/select-new-import-purchases";
import { getImportReturn } from "./import-service";
import { parseCreditCardStatementPdf } from "./parse-statement-pdf";

const dateKey = (value: Date | string) => new Date(value).toISOString().slice(0, 10);
const importItemTagEntityType = "CREDIT_CARD_IMPORT_ITEM";

export const CreateCreditCardImportBody = t.Object({
	creditCardId: t.String({ maxLength: 36, minLength: 1 }),
	file: t.File(),
	password: t.Optional(t.String({ maxLength: 128 })),
	provider: t.Union([
		t.Literal("MERCADO_PAGO"),
		t.Literal("BRADESCO"),
		t.Literal("INTER"),
		t.Literal("NUBANK"),
		t.Literal("PICPAY"),
		t.Literal("WILL_BANK"),
	]),
	statementId: t.Optional(t.String({ maxLength: 36, minLength: 1 })),
});

export async function createUploadedCreditCardImport(
	userId: string,
	body: typeof CreateCreditCardImportBody.static,
	guard?: () => Promise<void>,
	complete?: (result: { importId: string | null; ignoredCount: number }) => Promise<void>,
) {
	if (body.file.type !== "application/pdf" && !body.file.name.toLowerCase().endsWith(".pdf"))
		throw new HttpException("Envie um arquivo PDF", 400);
	const fileBytes = new Uint8Array(await body.file.arrayBuffer());
	if (fileBytes.length < 5 || new TextDecoder().decode(fileBytes.slice(0, 5)) !== "%PDF-")
		throw new HttpException("Envie um PDF válido", 400);
	const parsedStatement = await parseCreditCardStatementPdf(fileBytes.buffer, body.provider, body.password);
	return createParsedCreditCardImport(
		userId,
		{
			creditCardId: body.creditCardId,
			fileName: body.file.name,
			statement: parsedStatement,
			statementId: body.statementId,
		},
		guard,
		complete,
	);
}

export interface ParsedStatementFile {
	fileName: string;
	statement: ParsedCreditCardStatement;
}
export type ParsedStatementOutcome =
	| { error: null; ignoredCount: number; importId: string | null }
	| { error: string; ignoredCount: 0; importId: null };

/** Imports a statement already parsed on the client, so the PDF itself never reaches the server. */
export async function createParsedCreditCardImport(
	userId: string,
	body: {
		creditCardId: string;
		fileName: string;
		statement: ParsedCreditCardStatement;
		statementId?: string;
	},
	guard?: () => Promise<void>,
	complete?: (result: { importId: string | null; ignoredCount: number }) => Promise<void>,
) {
	return withRawTransaction(async () => {
		await guard?.();
		const [outcome] = await importStatementsIntoCard(
			userId,
			body.creditCardId,
			[{ fileName: body.fileName, statement: body.statement }],
			body.statementId,
			false,
		);
		const result = {
			creditCardImport: outcome!.importId ? await getImportReturn(userId, outcome!.importId) : null,
			ignoredCount: outcome!.ignoredCount,
		};
		await complete?.({
			ignoredCount: result.ignoredCount,
			importId: result.creditCardImport?.id ?? null,
		});
		return result;
	});
}

/**
 * Imports several parsed statements of one card, in order, in one transaction. The card's book is
 * loaded and locked once and saved once; each file still sees what the previous ones changed
 * (statement cycles, pending items), so the outcome equals importing them one request at a time.
 * A file that fails is rolled back on its own and reported, without stopping the others. Pending
 * imports are returned by id only: opening one normalizes it, as it already does for any import.
 */
export async function createParsedCreditCardImports(
	userId: string,
	body: { creditCardId: string; files: ParsedStatementFile[]; statementId?: string },
	/** Runs inside the transaction right after each file, so callers can report it before the batch ends. */
	onFile?: (result: ParsedBatchFileResult) => Promise<void>,
) {
	const result = (outcome: ParsedStatementOutcome, index: number): ParsedBatchFileResult => ({
		error: outcome.error,
		fileName: body.files[index]!.fileName,
		ignoredCount: outcome.ignoredCount,
		importId: outcome.importId,
		index,
		status: outcome.error === null ? "SUCCEEDED" : "FAILED",
		success: outcome.error === null,
	});
	const outcomes = await withRawTransaction(() =>
		importStatementsIntoCard(
			userId,
			body.creditCardId,
			body.files,
			body.statementId,
			true,
			onFile && ((outcome, index) => onFile(result(outcome, index))),
		),
	);
	return { batchId: crypto.randomUUID(), results: outcomes.map(result), status: "COMPLETED" as const };
}

export interface ParsedBatchFileResult {
	error: string | null;
	fileName: string;
	ignoredCount: number;
	importId: string | null;
	index: number;
	status: "FAILED" | "SUCCEEDED";
	success: boolean;
}

interface ImportContext {
	asOf: string;
	book: CreditBook;
	creditCardId: string;
	/** Every installment, refund and charge of the card as last read: the `CreditEntry` view only projects them. */
	entries: CreditReadRow[];
	entriesFingerprint: string;
	flush: () => Promise<void>;
	statementId: string | undefined;
	userId: string;
}

const bookEntriesFingerprint = (book: CreditBook) =>
	JSON.stringify([book.installments, book.refunds, book.charges]);

/** Re-reads the card entries when earlier files of the batch changed the book they project. */
async function refreshEntries(context: ImportContext) {
	if (bookEntriesFingerprint(context.book) === context.entriesFingerprint) return;
	await context.flush();
	context.entries = await readCreditEntries(context.creditCardId);
	context.entriesFingerprint = bookEntriesFingerprint(context.book);
}

/** What a save followed by a reload would leave in memory, so the next file starts from the same book. */
function settleBook(book: CreditBook, asOf: string) {
	materializeBookInstallments(book, asOf);
	normalizeBookStatements(book);
}

async function importStatementsIntoCard(
	userId: string,
	creditCardId: string,
	files: ParsedStatementFile[],
	statementId: string | undefined,
	isolate: boolean,
	onOutcome?: (outcome: ParsedStatementOutcome, index: number) => Promise<void>,
): Promise<ParsedStatementOutcome[]> {
	const asOf = await userFinancialDate(userId);
	return withRawTransaction(async query => {
		const book = await loadCreditBook(query, userId, creditCardId, true, true, userId);
		let saved = structuredClone(book);
		const flush = async () => {
			try {
				settleBook(book, asOf);
				await saveCreditBook(query, book, saved);
			} catch (error) {
				if (error instanceof RangeError) throw new HttpException(error.message, 400);
				throw error;
			}
			saved = structuredClone(book);
		};
		const context: ImportContext = {
			asOf,
			book,
			creditCardId,
			entries: await readCreditEntries(creditCardId),
			entriesFingerprint: bookEntriesFingerprint(book),
			flush,
			statementId,
			userId,
		};
		const outcomes: ParsedStatementOutcome[] = [];
		for (const file of files) {
			if (!isolate) {
				outcomes.push({ error: null, ...(await importStatementIntoBook(context, file)) });
				continue;
			}
			// A failing file leaves neither rows nor book changes behind, and the next one still runs.
			const bookBefore = structuredClone(book);
			const savedBefore = saved;
			const entriesBefore = [context.entries, context.entriesFingerprint] as const;
			await executeRaw("SAVEPOINT import_parsed_statement");
			try {
				outcomes.push({ error: null, ...(await importStatementIntoBook(context, file)) });
				await executeRaw("RELEASE SAVEPOINT import_parsed_statement");
			} catch (error) {
				await executeRaw("ROLLBACK TO SAVEPOINT import_parsed_statement");
				await executeRaw("RELEASE SAVEPOINT import_parsed_statement");
				Object.assign(book, bookBefore);
				saved = savedBefore;
				[context.entries, context.entriesFingerprint] = entriesBefore;
				outcomes.push({
					error:
						error instanceof HttpException || error instanceof RangeError
							? error.message
							: "Não foi possível importar a fatura",
					ignoredCount: 0,
					importId: null,
				});
			}
			await onOutcome?.(outcomes.at(-1)!, outcomes.length - 1);
		}
		await flush();
		return outcomes;
	});
}

async function importStatementIntoBook(context: ImportContext, file: ParsedStatementFile) {
	const { book, creditCardId, userId } = context;
	const parsedStatement = file.statement;
	const body = { creditCardId, fileName: file.fileName, statementId: context.statementId };
	const resolvedDates = (() => {
		try {
			const dates = resolveImportStatementDates(parsedStatement, book, body.statementId);
			if (body.statementId) synchronizeImportedStatementDates(book, dates, body.statementId);
			if (parsedStatement.nextStatementDate)
				synchronizeNextImportedStatement(
					book,
					parsedStatement.nextStatementDate,
					dates.statementDate,
				);
			return dates;
		} catch (error) {
			if (error instanceof RangeError) throw new HttpException(error.message, 400);
			throw error;
		}
	})();
	settleBook(book, context.asOf);
	const statement = { ...parsedStatement, ...resolvedDates };
	const reportedPreviousBalance =
		statement.reportedPreviousBalance ??
		statement.purchases.find(purchase =>
			/^(saldo\s+(anterior|financiado)|saldo devedor anterior)/i.test(purchase.description.trim()),
		)?.installmentAmount;
	const purchases = combineAnticipationRefunds(
		assignCreditCardPurchaseExternalIds(
			filterZeroValuePurchases(
				statement.purchases.filter(
					purchase => statementEntryKind(purchase.description) !== "BALANCE",
				),
			),
			body.creditCardId,
		),
		book.purchases.map(p => ({
			id: p.id,
			installmentAmountsCents: p.installmentAmountsCents,
			purchaseDate: p.purchaseDate,
			totalAmount: p.totalAmountCents / 100,
		})),
	);
	// The view only projects the book: re-read it when the file needs fresh statement links.
	if (purchases.some(p => importedAnticipation(p.description))) await refreshEntries(context);
	const [existing, pending] = await Promise.all([
		queryRaw<CreditReadRow>(
			`SELECT * FROM "CreditEntry" WHERE "creditCardId"=$1 AND "externalId"=ANY($2)`,
			[body.creditCardId, purchases.map(p => p.externalId)],
		),
		queryRaw<{ creditCardImportId: string; currentInstallment: number; externalId: string }>(
			`SELECT i."creditCardImportId", i."currentInstallment", i."externalId"
      FROM "CreditCardImportItem" i JOIN "CreditCardImport" b ON b."id"=i."creditCardImportId"
      WHERE b."creditCardId"=$1 AND b."status"='PENDING'
      UNION ALL
      SELECT i."creditCardImportId", 1 AS "currentInstallment", json_array_elements_text(i."taxSourceExternalIds") AS "externalId"
      FROM "CreditCardImportItem" i JOIN "CreditCardImport" b ON b."id"=i."creditCardImportId"
      WHERE b."creditCardId"=$1 AND b."status"='PENDING'`,
			[body.creditCardId],
		),
	]);
	const existingCardEntries = context.entries;
	const anticipatedPlans = purchases.some(
		p => p.installmentAmount > 0 && importedAnticipation(p.description),
	)
		? new Map(book.purchases.map(p => [p.id, p.installmentAmountsCents]))
		: new Map<string, number[]>();
	const identities = await queryRaw<{ externalId: string; purchaseId: string }>(
		`SELECT i."externalId", i."purchaseId" FROM "CreditPurchaseImportIdentity" i
				 JOIN "CreditPurchaseRecord" p ON p."id"=i."purchaseId"
				 WHERE p."creditCardId"=$1 AND p."userId"=$2 AND i."externalId"=ANY($3::text[])`,
		[body.creditCardId, userId, purchases.map(p => p.externalId)],
	);
	const existingRoots = new Map([
		...confirmedImportRoots(purchases, existingCardEntries),
		...identities.map(identity => [identity.externalId, identity.purchaseId] as const),
		...existingImportRoots(existing),
	]);
	const existingRootIds = [...new Set(existingRoots.values())];
	const existingInstallments = existingCardEntries.filter(p =>
		existingRootIds.includes(p.purchaseId ?? p.id),
	);
	const newPurchases = resolvePlaceholderOriginals(
		selectNewImportPurchases(purchases, existingRoots, existingInstallments, pending),
		existingCardEntries,
	);
	for (const purchase of newPurchases) {
		if (
			purchase.installmentAmount < 0 ||
			!importedAnticipation(purchase.description) ||
			purchase.reconciledCreditPurchaseId
		)
			continue;
		const matches = existingCardEntries.filter(
			entry =>
				!entry.parentId &&
				!entry.isRefund &&
				!entry.isStatementCharge &&
				entry.installments === purchase.installments &&
				dateKey(entry.purchaseDate) <= purchase.purchaseDate.slice(0, 10) &&
				hasMatchingInstallmentSum(
					anticipatedPlans.get(entry.id) ??
						distributePurchaseCents(
							Math.round(Number(entry.totalAmount) * 100),
							entry.installments,
						),
					importedAnticipation(purchase.description)!.reduce(
						(sum, part) => sum + part.amountCents,
						0,
					),
				) &&
				entry.description.normalize("NFKC").trim().toLocaleLowerCase("pt-BR") ===
					withoutImportedAnticipation(purchase.description)
						.normalize("NFKC")
						.trim()
						.toLocaleLowerCase("pt-BR") &&
				Math.abs(Number(entry.totalAmount) - purchase.totalAmount) <= 1,
		);
		if (matches.length === 1) {
			purchase.reconciledCreditPurchaseId = matches[0]!.id;
			purchase.purchaseDate = dateKey(matches[0]!.purchaseDate);
			purchase.totalAmount = Number(matches[0]!.totalAmount);
		}
	}
	const statementId = book.statements.find(
		item => !item.isForecast && item.statementDate === statement.statementDate,
	)?.id;
	for (let index = newPurchases.length - 1; index >= 0; index--) {
		const purchase = newPurchases[index]!;
		const anticipated = importedAnticipation(purchase.description);
		if (
			purchase.installmentAmount < 0 ||
			!anticipated ||
			!purchase.reconciledCreditPurchaseId ||
			!statementId
		)
			continue;
		const rootId = purchase.reconciledCreditPurchaseId;
		if (
			anticipated.every(installment =>
				existingCardEntries.some(
					entry =>
						(entry.id === rootId || entry.parentId === rootId) &&
						entry.currentInstallment === installment.number &&
						entry.hasImportedAmount &&
						entry.statementId === statementId &&
						Math.round(Number(entry.installmentAmount) * 100) === installment.amountCents,
				),
			)
		)
			newPurchases.splice(index, 1);
	}
	const ignoredCount = purchases.length - newPurchases.length;
	if (!newPurchases.length) {
		const pendingImportId = findPendingImport(
			selectNewImportPurchases(purchases, existingRoots, existingInstallments, []),
			pending,
		);
		if (pendingImportId) return { ignoredCount, importId: pendingImportId };
		synchronizeImportedStatementDates(book, {
			dueDate: dateKey(new Date(`${statement.dueDate}T12:00:00`)),
			statementDate: dateKey(new Date(`${statement.statementDate}T12:00:00`)),
		}).isFullySynced = true;
		settleBook(book, context.asOf);
		return { ignoredCount, importId: null };
	}
	const creditCardImport = await createCreditCardBatch({
		creditCardId: body.creditCardId,
		dueDate: new Date(`${statement.dueDate}T12:00:00`),
		fileName: body.fileName.slice(0, 255),
		provider: statement.provider,
		reportedPreviousBalance:
			reportedPreviousBalance === undefined ? null : String(reportedPreviousBalance),
		statementDate: new Date(`${statement.statementDate}T12:00:00`),
		userId,
	});
	if (!creditCardImport) throw new HttpException("Não foi possível criar a importação", 500);
	await executeStatement(
		db.sql.public.CreditCardImportItem.insert(
			newPurchases.map(
				({
					financingSourceExternalId,
					financingTargetExternalId,
					placeholderOriginal: _placeholderOriginal,
					...purchase
				}) => ({
					...purchase,
					creditCardImportId: creditCardImport.id,
					description: financingSourceExternalId
						? withFinancingSource(purchase.description, financingSourceExternalId)
						: financingTargetExternalId
							? withFinancingTarget(purchase.description, financingTargetExternalId)
							: purchase.description,
					installmentAmount: String(purchase.installmentAmount),
					isStatementCharge: statementEntryKind(purchase.description) === "CHARGE",
					purchaseDate: purchase.purchaseDate,
					...(purchase.reconciledCreditPurchaseId && {
						reconciledCreditPurchaseId: purchase.reconciledCreditPurchaseId,
					}),
					totalAmount: String(purchase.totalAmount),
				}),
			),
		).build(),
	);
	const reconciledItems = await queryRows(
		db.sql.public.CreditCardImportItem.select(
			"id",
			"description",
			"reconciledCreditPurchaseId",
			"totalAmount",
		)
			.where((fields, functions) => functions.eq(fields.creditCardImportId, creditCardImport.id))
			.build(),
	);
	const existingTags = await getTagsByEntity(
		tagEntityType.creditPurchase,
		reconciledItems.flatMap(item =>
			item.reconciledCreditPurchaseId ? [item.reconciledCreditPurchaseId] : [],
		),
	);
	for (const item of reconciledItems) {
		const original = existingCardEntries.find(entry => entry.id === item.reconciledCreditPurchaseId);
		if (!original) continue;
		await executeStatement(
			db.sql.public.CreditCardImportItem.update(
				(({ purchaseDate, ...values }) => ({
					...values,
					// The CreditEntry view is read through raw SQL, which yields a local-midnight Date.
					purchaseDate: format(purchaseDate, "yyyy-MM-dd"),
				}))(existingPurchaseImportValues(item.description, original)),
			)
				.where((fields, functions) => functions.eq(fields.id, item.id))
				.build(),
		);
		await replaceEntityTags({
			entityIds: [item.id],
			entityType: importItemTagEntityType,
			tags: existingTags.get(original.id) ?? [],
			userId,
		});
		await copySplitToImportItem({
			amount: Number(importedAnticipation(item.description) ? original.totalAmount : item.totalAmount),
			fallbackUserId: userId,
			fromCreditPurchaseId: original.id,
			itemId: item.id,
		});
	}
	return { ignoredCount, importId: creditCardImport.id };
}
