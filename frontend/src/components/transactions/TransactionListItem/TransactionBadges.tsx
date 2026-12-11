import {
	LuArrowRight,
	LuCreditCard,
	LuLandmark,
	LuReceiptText,
	LuRepeat2,
	LuStore,
	LuUnlink,
	LuUser,
	LuUsersRound,
} from "react-icons/lu";
import type { FinancialAccount } from "@/lib/api";
import { getTransactionAccountTypeLabel } from "@/lib/financial-account";
import { cn } from "@/lib/utils";
import { CreditCardPaymentInvoiceLabel } from "./CreditCardPaymentInvoiceLabel";
import { TransactionChip } from "./TransactionChip";

export interface TransactionBadgeAccount {
	id: string;
	name: string;
	/** Set when the account belongs to someone who does not share it: the badge names the person instead. */
	person?: { image?: string; name: string };
	rewardsKind?: "CASHBACK" | "POINTS";
	type?: FinancialAccount["type"];
}

export function TransactionBadges({
	accounts,
	appearance = "default",
	chipClassName,
	creditCardPayment,
	debtPersonName,
	detachedLabel,
	isRecurring = false,
	storeName,
	tags,
}: {
	accounts: TransactionBadgeAccount[];
	/** `glass` flows the chips into the statement row's metadata line. */
	appearance?: "default" | "glass";
	/** Extra classes for every chip (the import review renders them as pills). */
	chipClassName?: string;
	creditCardPayment?: { cardName: string; cardId: string; statementDate?: string };
	debtPersonName?: string;
	detachedLabel?: string;
	isRecurring?: boolean;
	storeName?: string | null;
	tags?: string[];
}) {
	const glass = appearance === "glass";
	return (
		<ul
			aria-label="Detalhes da transação"
			className={glass ? "contents" : "flex min-w-0 list-none flex-wrap items-center gap-1.5"}
		>
			{accounts.map((account, index) => (
				<li className={cn("flex min-w-0 items-center", glass ? "gap-1.5" : "gap-1")} key={account.id}>
					{index > 0 ? (
						<LuArrowRight
							aria-hidden="true"
							className={cn(
								"size-3 shrink-0",
								glass ? "text-[#75758a]" : "text-muted-foreground",
							)}
						/>
					) : null}
					<TransactionChip className={chipClassName} glass={glass}>
						{account.person ? (
							account.person.image ? (
								<img
									alt=""
									className="size-4 shrink-0 rounded-full object-cover"
									referrerPolicy="no-referrer"
									src={account.person.image}
								/>
							) : (
								<LuUser aria-hidden="true" />
							)
						) : account.type === "CREDIT_CARD" ? (
							<LuCreditCard aria-hidden="true" />
						) : (
							<LuLandmark aria-hidden="true" />
						)}
						<span className="min-w-0 truncate">
							{account.person ? null : (
								<>
									<span className="text-muted-foreground">
										{getTransactionAccountTypeLabel(account.type, account.rewardsKind)}
									</span>{" "}
								</>
							)}
							{account.name}
						</span>
					</TransactionChip>
				</li>
			))}
			{detachedLabel ? (
				<li>
					<TransactionChip className={chipClassName} glass={glass}>
						<LuUnlink
							aria-hidden="true"
							className={glass ? "!text-[#d97706]" : "text-amber-600"}
						/>
						<span>{detachedLabel}</span>
					</TransactionChip>
				</li>
			) : null}
			{creditCardPayment ? (
				<>
					<li className="min-w-0">
						<TransactionChip className={chipClassName} glass={glass}>
							<LuCreditCard aria-hidden="true" />
							<span className="min-w-0 truncate">
								<span className="text-muted-foreground">Cartão</span>{" "}
								{creditCardPayment.cardName}
							</span>
						</TransactionChip>
					</li>
					{creditCardPayment.statementDate ? (
						<li className="min-w-0">
							<TransactionChip className={chipClassName} glass={glass}>
								<LuReceiptText aria-hidden="true" />
								<span className="min-w-0 truncate">
									<span className="text-muted-foreground">Fatura</span>{" "}
									<CreditCardPaymentInvoiceLabel
										cardId={creditCardPayment.cardId}
										statementDate={creditCardPayment.statementDate}
									/>
								</span>
							</TransactionChip>
						</li>
					) : null}
				</>
			) : null}
			{storeName ? (
				<li className="min-w-0">
					<TransactionChip className={chipClassName} glass={glass}>
						<LuStore aria-hidden="true" />
						<span className="min-w-0 truncate">
							<span className="text-muted-foreground">Loja</span> {storeName}
						</span>
					</TransactionChip>
				</li>
			) : null}
			{debtPersonName ? (
				<li className="min-w-0">
					<TransactionChip className={chipClassName} glass={glass}>
						<LuUsersRound aria-hidden="true" />
						<span className="truncate">
							<span className="text-muted-foreground">Dívida</span> {debtPersonName}
						</span>
					</TransactionChip>
				</li>
			) : null}
			{isRecurring ? (
				<li>
					<TransactionChip className={chipClassName} glass={glass}>
						<LuRepeat2
							aria-hidden="true"
							className={glass ? "!text-[#8e92e5]" : "text-primary"}
						/>
						<span>Recorrência</span>
					</TransactionChip>
				</li>
			) : null}
			{tags?.map(tag => (
				<li className="min-w-0" key={tag}>
					<TransactionChip className={chipClassName} glass={glass}>
						<span className="truncate">{tag}</span>
					</TransactionChip>
				</li>
			))}
		</ul>
	);
}
