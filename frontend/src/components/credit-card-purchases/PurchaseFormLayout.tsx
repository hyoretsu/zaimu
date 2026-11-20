import type { ReactNode } from "react";
import { FormFieldRow } from "@/components/ui/FormFieldRow";

/** Shared field order for every credit card purchase dialog (create, edit and imported edit). */
export function PurchaseFormLayout({
	amount,
	card,
	charge,
	currency,
	date,
	debt,
	description,
	fees,
	installments,
	notices,
	store,
	statement,
	summary,
	tags,
	targetAmount,
	taxes,
	time,
}: {
	amount: ReactNode;
	card?: ReactNode;
	charge?: ReactNode;
	currency?: ReactNode;
	date: ReactNode;
	debt: ReactNode;
	description: ReactNode;
	fees?: ReactNode;
	installments: ReactNode;
	notices?: ReactNode;
	statement?: ReactNode;
	store: ReactNode;
	summary?: ReactNode;
	tags: ReactNode;
	targetAmount?: ReactNode;
	taxes?: ReactNode;
	time: ReactNode;
}) {
	return (
		<>
			{card || statement ? (
				<FormFieldRow>
					{card}
					{statement}
				</FormFieldRow>
			) : null}
			<FormFieldRow className="grid-cols-1">{description}</FormFieldRow>
			<FormFieldRow className="grid-cols-1">{store}</FormFieldRow>
			{notices}
			<FormFieldRow>
				{currency}
				{amount}
				{installments}
			</FormFieldRow>
			{targetAmount}
			<FormFieldRow>
				{date}
				{time}
			</FormFieldRow>
			{tags}
			{charge}
			{fees}
			{taxes}
			{debt}
			{summary}
		</>
	);
}
