import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LuPlus } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { type FinancialInstitutionYieldPolicy, getFinancialInstitutionsByIdPolicies } from "@/lib/api";
import { useCacheIdentity } from "@/lib/query-cache";
import { policyDay } from "@/routes/accounts/components/InstitutionYieldDialog/policy-selection";
import { showToast } from "@/stores";
import { PolicyDraftDialog } from "./PolicyDraftDialog";
import { policyProfileKey } from "./PolicyDraftEditor";
import { PolicyRow } from "./PolicyRow";
import { DEFAULT_PROFILE_NAME } from "./proposal";
import type { ExistingProfile, InstitutionFormState, PolicyDraft, PolicyRemoval } from "./types";

const scopeKey = (policy: FinancialInstitutionYieldPolicy) =>
	`${policy.countryCode ?? ""}:${policy.accountType ?? ""}`;
const sortKey = (policy: FinancialInstitutionYieldPolicy) =>
	`${scopeKey(policy)}:${policyDay(policy.effectiveDate)}`;

/** Group key of the default profile: its id once it exists, its reserved name before the institution is created. */
export const defaultPolicyGroupKey = (profiles: ExistingProfile[], institutionId?: string) => {
	const found = profiles.find(profile => profile.isDefault);
	return found ? `id:${found.id}` : institutionId ? "" : `name:${DEFAULT_PROFILE_NAME}`;
};

/** Yield policies of one profile: approved ones read-only, pending edits as drafts. */
export function ProfilePolicies({
	disabled,
	groupKey,
	institutionId,
	onChange,
	profiles,
	state,
}: {
	disabled: boolean;
	/** `id:<profileId>` for an existing profile or `name:<name>` for one created in this edit. */
	groupKey: string;
	institutionId?: string;
	onChange: (patch: Partial<InstitutionFormState>) => void;
	profiles: ExistingProfile[];
	state: InstitutionFormState;
}) {
	const identity = useCacheIdentity();
	const [open, setOpen] = useState(false);
	const [editing, setEditing] = useState<PolicyDraft>();
	const [presetProfile, setPresetProfile] = useState<string>();
	const query = useQuery({
		enabled: !!institutionId,
		queryFn: () =>
			getFinancialInstitutionsByIdPolicies({ path: { id: institutionId! } }).then(
				result => result.data,
			),
		queryKey: ["identity", identity, "institution-policies", institutionId],
	});
	const defaultProfile = profiles.find(profile => profile.isDefault);
	const approved = (query.data ?? []).filter(policy => !policy.status || policy.status === "APPROVED");
	const existingKey = (policy: FinancialInstitutionYieldPolicy) =>
		policy.profileId
			? `id:${policy.profileId}`
			: defaultProfile
				? `id:${defaultProfile.id}`
				: `name:${DEFAULT_PROFILE_NAME}`;
	const removalOf = (policy: FinancialInstitutionYieldPolicy) => ({
		accountType: policy.accountType ?? undefined,
		countryCode: policy.countryCode ?? undefined,
		effectiveDate: policyDay(policy.effectiveDate),
		profileId: existingKey(policy).slice(3),
	});
	const sameRemoval = (left: PolicyRemoval, right: PolicyRemoval) =>
		left.profileId === right.profileId &&
		left.accountType === right.accountType &&
		left.countryCode === right.countryCode &&
		left.effectiveDate === right.effectiveDate;
	const isRemoved = (policy: FinancialInstitutionYieldPolicy) =>
		state.removedPolicies.some(removal => sameRemoval(removal, removalOf(policy)));
	const toggleRemoval = (policy: FinancialInstitutionYieldPolicy) => {
		const removal = removalOf(policy);
		onChange({
			removedPolicies: isRemoved(policy)
				? state.removedPolicies.filter(item => !sameRemoval(item, removal))
				: [...state.removedPolicies, removal],
		});
	};
	const replaced = (policy: FinancialInstitutionYieldPolicy) =>
		state.policies.some(
			draft =>
				policyProfileKey(draft) === existingKey(policy) &&
				scopeKey(draft.policy) === scopeKey(policy) &&
				draft.policy.replacesEffectiveDate === policyDay(policy.effectiveDate),
		);
	const save = ([first, ...rest]: Omit<PolicyDraft, "key">[]) => {
		const known = editing && state.policies.some(item => item.key === editing.key);
		const added = rest.map(draft => ({ ...draft, key: crypto.randomUUID() }));
		onChange({
			policies: known
				? [
						...state.policies.map(item =>
							item.key === editing.key ? { ...first!, key: item.key } : item,
						),
						...added,
					]
				: [...state.policies, { ...first!, key: crypto.randomUUID() }, ...added],
		});
		showToast(editing ? "Política atualizada na edição" : "Política adicionada à edição", "info");
	};
	const openDialog = (draft: PolicyDraft | undefined, profileKey?: string) => {
		setEditing(draft);
		setPresetProfile(profileKey);
		setOpen(true);
	};
	const loading = !!institutionId && query.isPending;
	const drafts = state.policies.filter(draft => policyProfileKey(draft) === groupKey);
	const rows = [
		...approved
			.filter(policy => existingKey(policy) === groupKey && !replaced(policy))
			.map(policy => ({
				draft: {
					key: `existing:${sortKey(policy)}`,
					policy: { ...policy, replacesEffectiveDate: policyDay(policy.effectiveDate) },
					profileId: groupKey.startsWith("id:") ? groupKey.slice(3) : undefined,
				} satisfies PolicyDraft,
				source: policy,
				status: isRemoved(policy) ? ("removed" as const) : undefined,
			})),
		...drafts.map(draft => ({
			draft,
			source: undefined,
			status: draft.policy.replacesEffectiveDate ? ("changed" as const) : ("new" as const),
		})),
	].toSorted((left, right) => sortKey(left.draft.policy).localeCompare(sortKey(right.draft.policy)));
	return (
		<div className="grid min-w-0 gap-3">
			{loading ? (
				<div className="grid gap-2">
					<Skeleton className="h-24" />
					<Skeleton className="h-24" />
				</div>
			) : query.isError ? (
				<div className="grid gap-2">
					<p role="alert">Não foi possível carregar as políticas atuais.</p>
					<ActionGroup>
						<Button onClick={() => void query.refetch()} type="button" variant="outline">
							Tentar novamente
						</Button>
					</ActionGroup>
				</div>
			) : (
				<>
					{rows.length ? (
						<ul className="grid gap-2">
							{rows.map(({ draft, source, status }) => (
								<PolicyRow
									disabled={disabled}
									key={draft.key}
									onEdit={() => openDialog(draft)}
									onRemove={() =>
										source
											? toggleRemoval(source)
											: onChange({
													policies: state.policies.filter(
														item => item.key !== draft.key,
													),
												})
									}
									policy={draft.policy}
									status={status}
								/>
							))}
						</ul>
					) : (
						<p className="text-muted-foreground text-sm">
							Sem política própria: usa o rendimento geral da instituição.
						</p>
					)}
					<ActionGroup>
						<Button
							disabled={disabled}
							onClick={() => openDialog(undefined, groupKey)}
							size="sm"
							type="button"
							variant="outline"
						>
							<LuPlus />
							Adicionar política
						</Button>
					</ActionGroup>
				</>
			)}
			<PolicyDraftDialog
				countries={state.countries}
				draft={editing}
				initialProfileKey={presetProfile}
				institutionId={institutionId}
				key={`${editing?.key ?? "new"}:${presetProfile ?? ""}`}
				newProfileNames={state.newProfiles.map(profile => profile.name.trim()).filter(Boolean)}
				onOpenChange={setOpen}
				onSubmit={save}
				open={open}
				profiles={profiles}
			/>
		</div>
	);
}
