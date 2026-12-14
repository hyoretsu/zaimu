import type { InstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import { FormSection } from "@/components/ui/FormSection";
import { cardRulesSummary } from "./card-rules-summary";
import { InstitutionCardRuleFields } from "./InstitutionCardRuleFields";

/** Card rules of one scope: the institution default in the main form, a profile's own rules in its modal. */
export function CardRulesSection({
	disabled,
	onChange,
	rules,
}: {
	disabled: boolean;
	onChange: (rules: InstitutionCardRules) => void;
	rules: InstitutionCardRules;
}) {
	return (
		<FormSection summary={cardRulesSummary(rules)} title="Regras de cartão">
			<fieldset className="grid min-w-0 gap-4" disabled={disabled}>
				<InstitutionCardRuleFields onChange={onChange} value={rules} />
			</fieldset>
		</FormSection>
	);
}
