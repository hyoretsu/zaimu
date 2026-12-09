import { LuTriangleAlert } from "react-icons/lu";
import { FormField } from "@/components/ui/FormField";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { Skeleton } from "@/components/ui/Skeleton";
import { useBankSyncInstitutions } from "@/hooks/use-bank-sync";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import type { BankSyncInstitution } from "@/lib/api";
import { sortByLabel } from "@/lib/sort-by-label";
import { cn } from "@/lib/utils";

const OPERATIONAL = "OPERATIONAL";

export function InstitutionPicker({
	onChange,
	provider,
	value,
}: {
	onChange: (institution: BankSyncInstitution) => void;
	provider: string;
	value: BankSyncInstitution | null;
}) {
	const institutions = useBankSyncInstitutions(provider);
	const [search, setSearch] = useDebouncedInput("", () => undefined);
	const term = search.trim().toLocaleLowerCase("pt-BR");
	const visible = sortByLabel(
		(institutions.data ?? []).filter(
			institution => !term || institution.name.toLocaleLowerCase("pt-BR").includes(term),
		),
		institution => institution.name,
	);
	return (
		<div className="space-y-3">
			<FormField
				id="bank-sync-institution-search"
				label="Banco"
				name="bank-sync-institution-search"
				onChange={event => setSearch(event.currentTarget.value)}
				placeholder="Ex: Nubank"
				type="search"
				value={search}
			/>
			{institutions.isPending ? (
				<div aria-label="Carregando bancos" className="space-y-2" role="status">
					<Skeleton className="h-12" />
					<Skeleton className="h-12" />
					<Skeleton className="h-12" />
				</div>
			) : institutions.isError ? (
				<p className="text-destructive" role="alert">
					{institutions.error.message}
				</p>
			) : !visible.length ? (
				<p className="text-muted-foreground text-sm">Nenhum banco encontrado.</p>
			) : (
				<ScrollArea className="h-72 rounded-lg border">
					<ul aria-label="Bancos disponíveis" className="divide-y">
						{visible.map(institution => {
							const selected = value?.id === institution.id;
							const degraded = institution.status !== OPERATIONAL;
							return (
								<li key={institution.id}>
									<button
										aria-pressed={selected}
										className={cn(
											"hover:bg-muted/70 flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left",
											selected && "bg-muted",
										)}
										onClick={() => onChange(institution)}
										type="button"
									>
										{institution.logoUrl ? (
											<img
												alt=""
												className="size-8 shrink-0 rounded-md object-contain"
												height={32}
												loading="lazy"
												src={institution.logoUrl}
												width={32}
											/>
										) : (
											<span className="bg-muted size-8 shrink-0 rounded-md" />
										)}
										<span className="min-w-0 flex-1 truncate">{institution.name}</span>
										{degraded && (
											<span className="flex shrink-0 items-center gap-1 text-xs text-amber-600">
												<LuTriangleAlert />
												Instável
											</span>
										)}
									</button>
								</li>
							);
						})}
					</ul>
				</ScrollArea>
			)}
			{value && value.status !== OPERATIONAL && (
				<p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="alert">
					{value.name} está com instabilidade no momento. A conexão pode falhar ou demorar; tente
					novamente mais tarde se isso acontecer.
				</p>
			)}
		</div>
	);
}
