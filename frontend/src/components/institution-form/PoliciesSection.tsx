import { FormSection } from "@/components/ui/FormSection";
import { defaultPolicyGroupKey, ProfilePolicies } from "./ProfilePolicies";
import type { ExistingProfile, InstitutionFormState } from "./types";

/** Yield policies of the default profile; other profiles edit theirs in their own submodal. */
export function PoliciesSection({
	disabled,
	institutionId,
	onChange,
	profiles,
	state,
}: {
	disabled: boolean;
	institutionId?: string;
	onChange: (patch: Partial<InstitutionFormState>) => void;
	profiles: ExistingProfile[];
	state: InstitutionFormState;
}) {
	return (
		<FormSection summary="Faixas e períodos do rendimento padrão" title="Políticas de rendimento">
			<ProfilePolicies
				disabled={disabled}
				groupKey={defaultPolicyGroupKey(profiles, institutionId)}
				institutionId={institutionId}
				onChange={onChange}
				profiles={profiles}
				state={state}
			/>
		</FormSection>
	);
}
