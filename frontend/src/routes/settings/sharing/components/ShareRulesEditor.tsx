import { LuPlus, LuTrash2 } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Skeleton } from "@/components/ui/Skeleton";
import type { DataSharePermission, DataShareScope } from "@/lib/api/data-shares";
import { isDraftComplete, newDraft, type RuleDraft } from "./rule-drafts";
import { permissionLabels, resourceTypeLabels, scopeLabels } from "./share-labels";
import { useShareTargets } from "./use-share-targets";

const toggle = (list: readonly string[], value: string) =>
	list.includes(value) ? list.filter(item => item !== value) : [...list, value];

const scopeHints: Record<DataShareScope, string> = {
	ALL: "Tudo o que você tem hoje e o que criar depois.",
	ENTITY: "Somente os itens escolhidos.",
	INSTITUTION:
		"Contas, poupanças, investimentos e cartões das instituições escolhidas, inclusive os futuros.",
	RESOURCE_TYPE: "Todos os itens dos tipos escolhidos, inclusive os futuros.",
	TAG: "Transações e compras com as tags escolhidas (e suas subtags), inclusive as futuras.",
};

export function ShareRulesEditor({
	drafts,
	onChange,
}: {
	drafts: RuleDraft[];
	onChange: (drafts: RuleDraft[]) => void;
}) {
	const targets = useShareTargets(true);
	const update = (key: string, patch: Partial<RuleDraft>) =>
		onChange(drafts.map(draft => (draft.key === key ? { ...draft, ...patch } : draft)));
	if (targets.isPending) return <Skeleton className="h-40 w-full" />;
	if (targets.isError)
		return (
			<div role="alert">
				<p>Não foi possível carregar seus itens para compartilhar.</p>
				<Button onClick={targets.retry} type="button" variant="outline">
					Tentar novamente
				</Button>
			</div>
		);
	const targetOptions = (scope: DataShareScope) =>
		scope === "RESOURCE_TYPE"
			? Object.entries(resourceTypeLabels).map(([value, label]) => ({ label, value }))
			: scope === "INSTITUTION"
				? targets.options.institutions
				: scope === "TAG"
					? targets.options.tags
					: targets.options.entities;
	return (
		<div className="space-y-4">
			{drafts.map((draft, index) => (
				<fieldset className="border-border grid gap-3 rounded-xl border p-3" key={draft.key}>
					<legend className="px-1 text-sm font-semibold">Regra {index + 1}</legend>
					<CustomSelect
						label="O que compartilhar"
						onValueChange={value =>
							update(draft.key, {
								scope: (value || draft.scope) as DataShareScope,
								targets: [],
							})
						}
						options={Object.entries(scopeLabels).map(([value, label]) => ({ label, value }))}
						placeholder="Escolha o que compartilhar"
						sortOptions={false}
						value={draft.scope}
					/>
					<p className="text-muted-foreground text-xs">{scopeHints[draft.scope]}</p>
					{draft.scope !== "ALL" && (
						<CustomSelect
							label={scopeLabels[draft.scope]}
							onValueChange={value =>
								update(draft.key, { targets: toggle(draft.targets, value) })
							}
							options={targetOptions(draft.scope)}
							placeholder="Escolha um ou mais"
							values={draft.targets}
						/>
					)}
					<CustomSelect
						label="Permissão"
						onValueChange={value =>
							update(draft.key, {
								permission: (value || draft.permission) as DataSharePermission,
							})
						}
						options={Object.entries(permissionLabels).map(([value, label]) => ({ label, value }))}
						placeholder="Escolha a permissão"
						sortOptions={false}
						value={draft.permission}
					/>
					{draft.permission === "EDIT" && (
						<p className="text-muted-foreground text-xs">
							Quem recebe poderá criar, alterar e excluir registros dentro dessa regra,
							inclusive criar novas contas e itens do mesmo tipo em seu nome.
						</p>
					)}
					{!isDraftComplete(draft) && (
						<p className="text-destructive text-xs" role="alert">
							Escolha ao menos um item para esta regra.
						</p>
					)}
					{drafts.length > 1 && (
						<Button
							aria-label={`Remover regra ${index + 1}`}
							onClick={() => onChange(drafts.filter(item => item.key !== draft.key))}
							size="sm"
							type="button"
							variant="outline"
						>
							<LuTrash2 /> Remover regra
						</Button>
					)}
				</fieldset>
			))}
			<Button onClick={() => onChange([...drafts, newDraft()])} type="button" variant="outline">
				<LuPlus /> Adicionar regra
			</Button>
		</div>
	);
}
