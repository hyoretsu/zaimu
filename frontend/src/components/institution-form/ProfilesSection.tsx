import { useState } from "react";
import { LuSettings2, LuX } from "react-icons/lu";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormSection } from "@/components/ui/FormSection";
import { NewProfileForm } from "./NewProfileForm";
import { policyProfileKey } from "./PolicyDraftEditor";
import { ProfileDialog, type ProfileTarget } from "./ProfileDialog";
import type { ExistingProfile, InstitutionFormState } from "./types";

/** Profiles (plans such as Meli+) listed with a shortcut to their own submodal; the main form holds the defaults. */
export function ProfilesSection({
	disabled,
	institutionId,
	offersCards,
	offersYield,
	onChange,
	profiles,
	state,
}: {
	disabled: boolean;
	institutionId?: string;
	offersCards: boolean;
	offersYield: boolean;
	onChange: (patch: Partial<InstitutionFormState>) => void;
	profiles: ExistingProfile[];
	state: InstitutionFormState;
}) {
	const [open, setOpen] = useState<ProfileTarget>();
	const rows = [
		...profiles
			.filter(profile => !profile.isDefault)
			.map(profile => ({
				isNew: false,
				name: profile.name,
				own:
					profile.id in state.profileRules
						? state.profileRules[profile.id]
						: profile.creditCardRules,
				target: { id: profile.id, name: profile.name } as ProfileTarget,
			})),
		...state.newProfiles.map(profile => ({
			isNew: true,
			name: profile.name,
			own: profile.rules,
			target: { key: profile.key, name: profile.name } as ProfileTarget,
		})),
	];
	const policiesOf = (target: ProfileTarget) =>
		state.policies.filter(
			draft =>
				policyProfileKey(draft) === (target.id ? `id:${target.id}` : `name:${target.name.trim()}`),
		).length;
	return (
		<FormSection
			summary={`${rows.length} ${rows.length === 1 ? "perfil" : "perfis"} além do padrão`}
			title="Perfis"
		>
			<p className="text-muted-foreground text-sm">
				Perfis são planos ou categorias de cliente, como Meli+ ou Prime. Cada um pode ter regras de
				cartão, regras de empréstimo e políticas de rendimento próprias; o que não for definido segue
				o padrão da instituição.
			</p>
			{rows.length > 0 && (
				<ul className="grid gap-2">
					{rows.map(row => (
						<li
							className="flex min-w-0 items-center gap-2 rounded-xl border p-3"
							key={row.target.id ?? row.target.key}
						>
							<div className="min-w-0 flex-1">
								<h4 className="text-sm font-semibold break-words">
									{row.name} {row.isNew && <Badge>Novo</Badge>}
								</h4>
								<p className="text-muted-foreground text-xs">
									{row.own ? "Regras próprias" : "Segue as regras do padrão"}
									{policiesOf(row.target) > 0 &&
										` · ${policiesOf(row.target)} ${policiesOf(row.target) === 1 ? "alteração" : "alterações"} de rendimento`}
								</p>
							</div>
							{row.isNew && (
								<Button
									aria-label={`Remover perfil ${row.name}`}
									disabled={disabled}
									onClick={() =>
										onChange({
											newProfiles: state.newProfiles.filter(
												item => item.key !== row.target.key,
											),
											policies: state.policies.filter(
												item => policyProfileKey(item) !== `name:${row.name.trim()}`,
											),
										})
									}
									size="icon-sm"
									type="button"
									variant="outline"
								>
									<LuX />
								</Button>
							)}
							<Button
								disabled={disabled}
								onClick={() => setOpen(row.target)}
								size="sm"
								type="button"
								variant="outline"
							>
								<LuSettings2 />
								Configurar
							</Button>
						</li>
					))}
				</ul>
			)}
			<NewProfileForm disabled={disabled} onChange={onChange} profiles={profiles} state={state} />
			{open && (
				<ProfileDialog
					disabled={disabled}
					institutionId={institutionId}
					key={open.id ?? open.key}
					offersCards={offersCards}
					offersYield={offersYield}
					onChange={onChange}
					onClose={() => setOpen(undefined)}
					profiles={profiles}
					state={state}
					target={open}
				/>
			)}
		</FormSection>
	);
}
