import { FormField } from "@/components/ui/FormField";
import { FormSection } from "@/components/ui/FormSection";

/** Branch code and account number printed by the bank; bank sync fills them when the bank reports them. */
export function BankIdentityFields({
	accountNumber,
	branchCode,
	onAccountNumberChange,
	onBranchCodeChange,
}: {
	accountNumber: string;
	branchCode: string;
	onAccountNumberChange: (value: string) => void;
	onBranchCodeChange: (value: string) => void;
}) {
	return (
		<FormSection collapsible={false} title="Conta bancária">
			<div className="grid gap-4 sm:grid-cols-2">
				<FormField
					autoComplete="off"
					id="account-branch-code"
					label="Agência"
					maxLength={20}
					name="account-branch-code"
					onChange={event => onBranchCodeChange(event.currentTarget.value)}
					placeholder="0001"
					type="text"
					value={branchCode}
				/>
				<FormField
					autoComplete="off"
					id="account-number"
					label="Número da conta"
					maxLength={34}
					name="account-number"
					onChange={event => onAccountNumberChange(event.currentTarget.value)}
					placeholder="12345-6"
					type="text"
					value={accountNumber}
				/>
			</div>
		</FormSection>
	);
}
