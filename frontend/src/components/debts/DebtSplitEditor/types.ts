import type { DebtSplitInput } from "@/lib/api";

export interface DebtSplitEditorProps {
	amount: number;
	currencyCode?: string;
	disabled?: boolean;
	/** Card statement import the split belongs to: people come from the card owner. */
	importId?: string;
	onChange: (value: DebtSplitInput) => void;
	showParticipantDescriptions?: boolean;
	value: DebtSplitInput;
}
