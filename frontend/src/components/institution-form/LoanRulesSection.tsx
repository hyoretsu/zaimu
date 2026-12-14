import type { InstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import { FormSection } from "@/components/ui/FormSection";
import { loanRulesSummary } from "./card-rules-summary";
import { LoanRuleFields } from "./LoanRuleFields";

/** Loan conventions of one scope: the institution default in the main form, a profile's own in its modal. */
export function LoanRulesSection({
	disabled,
	onChange,
	rules,
}: {
	disabled: boolean;
	onChange: (rules: InstitutionCardRules) => void;
	rules: InstitutionCardRules;
}) {
	return (
		<FormSection summary={loanRulesSummary(rules)} title="Empréstimos">
			<fieldset className="grid min-w-0 gap-4" disabled={disabled}>
				<LoanRuleFields onChange={onChange} value={rules} />
			</fieldset>
		</FormSection>
	);
}
