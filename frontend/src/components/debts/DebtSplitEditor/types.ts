import type { DebtSplitInput } from "@/lib/api";

export interface DebtSplitEditorProps {
	amount: number;
	currencyCode?: string;
	disabled?: boolean;
	/** Owner of another person's account or card: the debt is registered under them, with their people. */
	ownerId?: string;
	onChange: (value: DebtSplitInput) => void;
	showParticipantDescriptions?: boolean;
	value: DebtSplitInput;
}
