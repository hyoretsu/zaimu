import type { Client } from "pg";

function random(seed: number) {
	let state = seed * 2654435761;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const month = (index: number) => {
	const year = 2025 + Math.floor((10 + index) / 12);
	return { month: ((10 + index) % 12) + 1, year };
};
const day = (year: number, monthNumber: number, value: number) =>
	`${year}-${String(monthNumber).padStart(2, "0")}-${String(value).padStart(2, "0")}`;

export async function seedCreditOverviewUser(client: Client, userId: string, seedNumber: number) {
	const rand = random(seedNumber);
	const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
	const pick = <T>(items: T[]) => items[int(0, items.length - 1)]!;
	const maybe = (probability: number) => rand() < probability;
	const id = (kind: string, ...parts: unknown[]) => [kind, seedNumber, ...parts].join("-");
	const insert = async (table: string, row: Record<string, unknown>) => {
		const keys = Object.keys(row);
		await client.query(
			`INSERT INTO "${table}" (${keys.map(key => `"${key}"`).join(",")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")})`,
			keys.map(key => {
				const value = row[key];
				return value !== null && typeof value === "object" ? JSON.stringify(value) : value;
			}),
		);
	};
	await client.query(`INSERT INTO "user" (id,email,name) VALUES ($1,$2,'U')`, [
		userId,
		`${userId}@t.invalid`,
	]);
	const institutionId = id("inst");
	await insert("FinancialInstitution", {
		creditInstallmentRemainderOnFirst: maybe(0.5),
		creditRefundLaterStatementPolicy: pick(["KEEP_INSTALLMENTS", "CANCEL_FUTURE_INSTALLMENTS", null]),
		creditRefundSameStatementPolicy: pick([
			"ANTICIPATE_INSTALLMENTS",
			"CANCEL_FUTURE_INSTALLMENTS",
			null,
		]),
		creditStatementClosingInclusive: maybe(0.5),
		id: institutionId,
		name: `Bank ${seedNumber}`,
		normalizedName: `bank ${seedNumber}`,
	});
	const accountIds: string[] = [];
	for (let c = 0; c < int(1, 3); c++) {
		const accountId = id("acc", c);
		const cardId = id("card", c);
		accountIds.push(accountId);
		const currency = pick(["BRL", "BRL", "USD"]);
		const statementDay = int(1, 28);
		const dueDay = int(1, 28);
		await insert("FinancialAccount", {
			id: accountId,
			institutionId: maybe(0.7) ? institutionId : null,
			name: `Card ${c}`,
			type: "CREDIT_CARD",
			userId,
		});
		await insert("CreditCard", {
			creditLimit: 5000,
			currency,
			dueDay,
			financialAccountId: accountId,
			id: cardId,
			statementDay,
			workingDueDate: maybe(0.3),
		});
		const statements: string[] = [];
		for (let m = 0; m < 24; m++) {
			const { month: mm, year } = month(m);
			const statementId = id("st", c, m);
			statements.push(statementId);
			const dueMonth = dueDay > statementDay ? { month: mm, year } : month(m + 1);
			await insert("CreditCardStatement", {
				creditCardId: cardId,
				dueDate: day(dueMonth.year, dueMonth.month, dueDay),
				id: statementId,
				isFullySynced: maybe(0.1),
				isPaid: maybe(0.3),
				manualTotalAmount: maybe(0.1) ? int(0, 90000) / 100 : null,
				paidAmount: maybe(0.3) ? int(0, 50000) / 100 : 0,
				statementDate: day(year, mm, statementDay),
				totalAmount: int(0, 90000) / 100,
			});
		}
		const purchaseCount = int(5, 14);
		const purchaseIds: string[] = [];
		for (let p = 0; p < purchaseCount; p++) {
			const purchaseId = id("pu", c, p);
			purchaseIds.push(purchaseId);
			const start = int(0, 14);
			const count = pick([1, 1, 2, 3, 6, 12]);
			const totalCents = int(1000, 300000);
			const { month: pm, year: py } = month(start);
			const imported = maybe(0.2);
			await insert("CreditPurchaseRecord", {
				bookingCurrency: currency,
				cashbackAccountId: maybe(0.3) ? pick(accountIds) : null,
				cashbackAmount: maybe(0.3) ? int(1, 900) / 100 : null,
				cashbackCurrency: maybe(0.15) ? pick(["BRL", "USD"]) : null,
				cashbackYieldPeriod: maybe(0.2) ? pick(["MONTHLY", "YEARLY"]) : null,
				cashbackYieldReferencePercentage: maybe(0.2) ? int(1, 120) : null,
				cashbackYieldReferenceRate: maybe(0.2) ? int(1, 15) : null,
				creditCardId: cardId,
				currency,
				description: pick([
					`Compra ${p}`,
					"Juros rotativo",
					"IOF do parcelamento",
					"Parcelamento - Fatura",
					"Saldo anterior",
					"Multa",
				]),
				exchangeRate: maybe(0.2) ? 5.1 : null,
				externalId: imported ? id("ext", c, p) : null,
				feeAmount: maybe(0.4) ? int(1, 5000) / 100 : null,
				feeDescription: maybe(0.4) ? pick(["IOF do parcelamento", "Taxa", null]) : null,
				fees: maybe(0.3) ? [{ amount: 1, name: "x", type: "FIXED" }] : [],
				id: purchaseId,
				originalAmount: maybe(0.2) ? 12.5 : null,
				purchaseDate: day(py, pm, int(1, 28)),
				recurrenceId: maybe(0.15) ? id("rec", p) : null,
				recurrenceOccurrenceDate: maybe(0.15) ? day(py, pm, int(1, 28)) : null,
				refinancingFeeAmount: maybe(0.3) ? int(1, 8000) / 100 : null,
				storeName: maybe(0.7) ? `Store ${p}` : null,
				time: maybe(0.5) ? "12:30:00" : null,
				totalAmount: totalCents / 100,
				userId,
			});
			let remaining = totalCents;
			for (let n = 1; n <= count; n++) {
				const cents = n === count ? remaining : Math.floor(totalCents / count);
				remaining -= cents;
				const statementIndex = Math.min(23, start + n - 1);
				const { month: im, year: iy } = month(statementIndex);
				await insert("CreditInstallmentPlan", {
					amount: cents / 100,
					dueDate: maybe(0.5) ? day(iy, im, dueDay) : null,
					hasImportedAmount: imported && maybe(0.6),
					number: n,
					purchaseId,
					statementDate: maybe(0.5) ? day(iy, im, statementDay) : null,
				});
				if (maybe(0.7))
					await insert("CreditInstallmentRecord", {
						amount: cents / 100,
						hasImportedAmount: imported && maybe(0.6),
						id: id("in", c, p, n),
						isSettled: false,
						number: n,
						occurrenceDate: day(iy, im, int(1, 28)),
						purchaseId,
						settledByPurchaseId: maybe(0.1) ? pick(purchaseIds) : null,
						statementId: statements[statementIndex],
					});
			}
			if (maybe(0.3)) {
				const statementIndex = Math.min(23, start + int(1, 3));
				const { month: rm, year: ry } = month(statementIndex);
				const cancels = maybe(0.3);
				await insert("CreditRefundRecord", {
					amount: (cancels ? totalCents : int(100, totalCents)) / 100,
					canceledInstallmentNumbers: cancels ? [count] : null,
					cancellationEligible: maybe(0.5),
					creditDate: day(ry, rm, int(1, 28)),
					deletedAt: maybe(0.1) ? "2026-02-01T00:00:00Z" : null,
					externalId: maybe(0.2) ? id("rext", c, p) : null,
					id: id("rf", c, p),
					policy: pick(["KEEP_INSTALLMENTS", "CANCEL_FUTURE_INSTALLMENTS"]),
					purchaseId,
					statementId: statements[statementIndex],
					time: maybe(0.5) ? "10:00:00" : null,
				});
			}
		}
		for (let k = 0; k < int(0, 4); k++) {
			const statementIndex = int(0, 23);
			const { month: cm, year: cy } = month(statementIndex);
			await insert("CreditStatementCharge", {
				amount: int(100, 20000) / 100,
				chargeDate: day(cy, cm, int(1, 28)),
				description: pick(["Juros", "Multa", "IOF"]),
				externalId: maybe(0.3) ? id("cext", c, k) : null,
				id: id("ch", c, k),
				isSettled: maybe(0.2),
				settledByPurchaseId: maybe(0.2) ? pick(purchaseIds) : null,
				statementId: statements[statementIndex],
				time: maybe(0.5) ? "09:00:00" : null,
			});
		}
		for (let k = 0; k < int(0, 5); k++) {
			const { month: tm, year: ty } = month(int(0, 20));
			await insert("Transaction", {
				amount: int(100, 100000) / 100,
				bookingCurrency: currency,
				conversionSource: pick(["DAILY", "POINTS"]),
				date: day(ty, tm, int(1, 28)),
				id: id("tx", c, k),
				paymentAmount: maybe(0.3) ? int(100, 90000) / 100 : null,
				paymentCreditCardId: cardId,
				type: "EXPENSE",
				userId,
			});
		}
	}
}
