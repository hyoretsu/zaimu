import { useOwnerName } from "@/components/sharing/use-owner-name";
import { useAccountNicknames } from "@/hooks/use-account-nicknames";
import type { Transaction } from "@/lib/api";
import type { TransactionBadgeAccount } from "./TransactionBadges";

/** Account chips (origin, destination, other person), card payment, detached label and tags of a transaction row. */
export function useTransactionBadges(transaction: Transaction) {
	const nicknames = useAccountNicknames();
	const sharedOwnerName = useOwnerName(transaction.counterpartOwnerId ?? "");
	const isCreditCard = transaction.source === "CREDIT_CARD";
	const originName =
		(transaction.originFinancialAccountId
			? nicknames.get(transaction.originFinancialAccountId)
			: undefined) ||
		transaction.originName ||
		transaction.sourceName;
	const destinationName =
		(transaction.destinationFinancialAccountId
			? nicknames.get(transaction.destinationFinancialAccountId)
			: undefined) ||
		transaction.destinationName ||
		(transaction.type === "INCOME" ? transaction.sourceName : undefined);
	// The other side of a transfer that crossed to another person is an ordinary account badge while the viewer
	// can still see that account (the viewer's own nickname wins); once access ends only the person remains.
	const counterpartPersonName = transaction.counterpartOwnerName || sharedOwnerName;
	const counterpartAccountLabel =
		(transaction.counterpartFinancialAccountId
			? nicknames.get(transaction.counterpartFinancialAccountId)
			: undefined) || transaction.counterpartAccountName;
	const counterpart: TransactionBadgeAccount | undefined = transaction.counterpartFinancialAccountId
		? counterpartAccountLabel
			? {
					id: transaction.counterpartFinancialAccountId,
					name: counterpartAccountLabel,
					type: (transaction.counterpartAccountType ?? undefined) as
						TransactionBadgeAccount["type"] | undefined,
				}
			: {
					id: transaction.counterpartFinancialAccountId,
					name: counterpartPersonName,
					person: {
						image: transaction.counterpartOwnerImage ?? undefined,
						name: counterpartPersonName,
					},
				}
		: undefined;
	const otherPerson = (id: string): TransactionBadgeAccount => ({
		id,
		name: sharedOwnerName,
		person: { name: sharedOwnerName },
	});
	const ownSide: TransactionBadgeAccount = {
		id: transaction.originFinancialAccountId || transaction.destinationFinancialAccountId || "account",
		name:
			(transaction.originFinancialAccountId ? originName : destinationName) ||
			(transaction.originFinancialAccountId ? "Conta de origem" : "Conta de destino"),
		rewardsKind:
			(transaction.originFinancialAccountId
				? transaction.originAccountRewardsKind
				: transaction.destinationAccountRewardsKind) ?? undefined,
		type:
			(transaction.originFinancialAccountId
				? transaction.originAccountType
				: transaction.destinationAccountType) ?? undefined,
	};
	const accounts: TransactionBadgeAccount[] =
		transaction.type === "TRANSFER" && counterpart
			? transaction.originFinancialAccountId
				? [ownSide, counterpart]
				: [counterpart, ownSide]
			: transaction.type === "TRANSFER"
				? [
						transaction.originFinancialAccountId
							? {
									id: transaction.originFinancialAccountId,
									name: originName || "Conta de origem",
									rewardsKind: transaction.originAccountRewardsKind ?? undefined,
									type: transaction.originAccountType ?? undefined,
								}
							: otherPerson("origin"),
						transaction.destinationFinancialAccountId
							? {
									id: transaction.destinationFinancialAccountId,
									name: destinationName || "Conta de destino",
									rewardsKind: transaction.destinationAccountRewardsKind ?? undefined,
									type: transaction.destinationAccountType ?? undefined,
								}
							: otherPerson("destination"),
					]
				: [
						{
							id:
								transaction.originFinancialAccountId ||
								transaction.destinationFinancialAccountId ||
								"account",
							name:
								(transaction.type === "INCOME" ? destinationName : originName) ||
								"Conta sem nome",
							rewardsKind:
								(transaction.type === "INCOME"
									? transaction.destinationAccountRewardsKind
									: transaction.originAccountRewardsKind) ?? undefined,
							type: isCreditCard
								? "CREDIT_CARD"
								: ((transaction.type === "INCOME"
										? transaction.destinationAccountType
										: transaction.originAccountType) ?? undefined),
						},
					];
	const detachedLabel =
		transaction.detachedKind === "CARD_PAYMENT" ? "Pagamento de fatura separado" : undefined;
	const tags = transaction.tags;
	const creditCardPayment =
		transaction.source !== "CREDIT_CARD" && transaction.paymentCreditCardId
			? {
					cardId: transaction.paymentCreditCardId,
					cardName: transaction.creditCardName || "Cartão de crédito",
					statementDate: transaction.creditCardStatementDate ?? undefined,
				}
			: undefined;

	return { accounts, creditCardPayment, detachedLabel, tags };
}
