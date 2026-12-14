import { defaultCardRules, type InstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { FormSection } from "@/components/ui/FormSection";
import { CardRulesSection } from "./CardRulesSection";
import { LoanRulesSection } from "./LoanRulesSection";
import { ProfilePolicies } from "./ProfilePolicies";
import type { ExistingProfile, InstitutionFormState } from "./types";

export interface ProfileTarget {
	/** Id of an existing profile; absent for one created in this edit. */
	id?: string;
	/** Key of a profile created in this edit. */
	key?: string;
	name: string;
}

/**
 * Submodal that edits one profile with the same sections as the institution defaults. Changes go straight
 * to the form state; discarding restores what the profile had when the submodal opened.
 */
export function ProfileDialog({
	disabled,
	institutionId,
	offersCards,
	offersYield,
	onChange,
	onClose,
	profiles,
	state,
	target,
}: {
	disabled: boolean;
	institutionId?: string;
	offersCards: boolean;
	offersYield: boolean;
	onChange: (patch: Partial<InstitutionFormState>) => void;
	onClose: () => void;
	profiles: ExistingProfile[];
	state: InstitutionFormState;
	target: ProfileTarget;
}) {
	const [snapshot] = useState(() => ({
		newProfiles: state.newProfiles,
		policies: state.policies,
		profileRules: state.profileRules,
		removedPolicies: state.removedPolicies,
	}));
	const existing = profiles.find(profile => profile.id === target.id);
	const created = state.newProfiles.find(profile => profile.key === target.key);
	const rules: InstitutionCardRules | null = existing
		? existing.id in state.profileRules
			? state.profileRules[existing.id]!
			: existing.creditCardRules
		: (created?.rules ?? null);
	const setRules = (next: InstitutionCardRules | null) => {
		if (existing) onChange({ profileRules: { ...state.profileRules, [existing.id]: next } });
		else if (created)
			onChange({
				newProfiles: state.newProfiles.map(profile =>
					profile.key === created.key ? { ...profile, rules: next } : profile,
				),
			});
	};
	return (
		<Dialog onOpenChange={open => !open && onClose()} open>
			<DialogContent className="sm:max-w-3xl">
				<DialogHeader>
					<DialogTitle>Perfil {target.name}</DialogTitle>
					<DialogDescription>
						As mesmas seções do padrão da instituição. Sem regras próprias, o perfil segue o
						padrão. Nada vale até a edição inteira ser salva.
					</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<CheckboxField
						checkboxProps={{
							checked: !!rules,
							disabled,
							onCheckedChange: checked =>
								setRules(checked === true ? (rules ?? state.rules) : null),
						}}
					>
						Usar regras próprias neste perfil
					</CheckboxField>
					{rules ? (
						<>
							{offersCards && (
								<CardRulesSection
									disabled={disabled}
									onChange={setRules}
									rules={rules ?? defaultCardRules}
								/>
							)}
							<LoanRulesSection disabled={disabled} onChange={setRules} rules={rules} />
						</>
					) : (
						<p className="text-muted-foreground text-sm">
							Sem regras próprias, o perfil segue as regras do padrão da instituição.
						</p>
					)}
					{offersYield && (
						<FormSection summary="Faixas e períodos do perfil" title="Políticas de rendimento">
							<ProfilePolicies
								disabled={disabled}
								groupKey={existing ? `id:${existing.id}` : `name:${target.name.trim()}`}
								institutionId={institutionId}
								onChange={onChange}
								profiles={profiles}
								state={state}
							/>
						</FormSection>
					)}
				</DialogBody>
				<DialogFooter>
					<Button
						onClick={() => {
							onChange(snapshot);
							onClose();
						}}
						type="button"
						variant="outline"
					>
						Descartar
					</Button>
					<Button onClick={onClose} type="button">
						Salvar
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
