import { LuWallet } from "react-icons/lu";
import { useOwnerLabel } from "@/components/sharing";
import { primaryCurrency } from "@/lib/account-assets";
import type { CreditCard, FinancialAccount } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import {
	getFinancialAccountOptionLabel,
	getFinancialAccountTypeLabel,
	isPointsAccount,
} from "@/lib/financial-account";
import { resolveInstitutionBrand } from "@/lib/institution-brand";
import { formatAmount } from "./amount-format";
import type { PickerOption } from "./OptionPicker";

/** Brand of an account's institution, falling back to its own name; the logo the backend stores wins. */
export function accountBrand(account: FinancialAccount | undefined) {
	const brand = resolveInstitutionBrand(
		account?.institution?.canonicalName,
		account?.institution?.name,
		...(account?.institution?.aliases ?? []),
		account?.institutionAlias,
		account?.name,
	);
	return { ...brand, logoUrl: account?.institution?.logoUrl || brand.logoUrl };
}

function accountBalance(account: FinancialAccount) {
	if (isPointsAccount(account)) {
		return account.pointsBalance === undefined
			? null
			: formatAmount(String(account.pointsBalance), "", true);
	}
	const currency = primaryCurrency(account);
	const balance = account.assets?.find(asset => asset.assetCode === currency)?.balance;
	return currency && balance !== undefined ? formatAmount(balance, currency) : null;
}

/** Picker options for accounts and cards, with institution logo, type, owner and balance. */
export function useAccountOptions() {
	const ownerLabel = useOwnerLabel();
	const account = (item: FinancialAccount): PickerOption => {
		const brand = accountBrand(item);
		const label = ownerLabel(getFinancialAccountOptionLabel(item), item);
		const balance = accountBalance(item);
		return {
			avatar:
				item.type === "CASH"
					? { color: "#22e39a", icon: LuWallet }
					: {
							color: brand.color,
							initial: (brand.label || label).charAt(0).toUpperCase(),
							logoUrl: brand.logoUrl,
						},
			description: [
				getFinancialAccountTypeLabel(item.type),
				item.isPrimary ? "Principal" : null,
				balance,
			]
				.filter(Boolean)
				.join(" · "),
			keywords: [brand.label, item.institution?.name ?? ""],
			label,
			value: item.id,
		};
	};
	const card = (item: CreditCard, cardAccount: FinancialAccount | undefined): PickerOption => {
		const brand = accountBrand(cardAccount);
		const label = ownerLabel(getCreditCardDisplayName(item), item);
		return {
			avatar: {
				color: brand.color,
				initial: (brand.label || label).charAt(0).toUpperCase(),
				logoUrl: brand.logoUrl,
			},
			description: item.currentStatement
				? `Fatura atual · vence ${item.currentStatement.dueDate.split("-").reverse().slice(0, 2).join("/")}`
				: `Vence todo dia ${item.dueDay}`,
			keywords: [brand.label],
			label,
			value: item.id,
		};
	};
	return { account, card };
}
