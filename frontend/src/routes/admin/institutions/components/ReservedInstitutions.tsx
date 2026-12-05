import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CollapsibleListingSection } from "@/components/ui/CollapsibleListingSection";
import { FormField } from "@/components/ui/FormField";
import { Skeleton } from "@/components/ui/Skeleton";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import { getFinancialInstitutionsReviewCatalog, useReservedInstitutions } from "@/lib/api";
import { normalizeInstitutionName } from "@/lib/financial-institution";
import { viewString } from "@/lib/view-state";
import { useAuthStore } from "@/stores/auth";
import { ReservedInstitutionRow } from "./ReservedInstitutionRow";

const PAGE_SIZE = 30;

/** Institutions reserved by bank sync: hidden from every selector until completed or merged as an alias. */
export function ReservedInstitutions() {
	const userId = useAuthStore(state => state.user?.id);
	const [search, setSearch] = useUrlViewState("reservedSearch", "", viewString);
	const [input, setInput] = useDebouncedInput(search, setSearch);
	const [visible, setVisible] = useState(PAGE_SIZE);
	const reserved = useReservedInstitutions();
	// Same query as the global catalog section: the merge targets are its approved institutions.
	const catalog = useQuery({
		queryFn: () => getFinancialInstitutionsReviewCatalog({}).then(result => result.data),
		queryKey: ["admin-institution-catalog", userId],
	});
	const approved = catalog.data?.filter(item => item.status === "APPROVED") ?? [];
	const term = normalizeInstitutionName(search);
	const filtered = reserved.data?.filter(
		item =>
			!term ||
			[item.name, ...item.aliases, ...item.providerNames].some(name =>
				normalizeInstitutionName(name).includes(term),
			),
	);
	const total = reserved.data?.length ?? 0;
	const pending = reserved.isPending || catalog.isPending;
	const error = reserved.error ?? catalog.error;
	return (
		<CollapsibleListingSection
			description="Instituições encontradas pela sincronização bancária, com apenas nome e logo. Ficam fora dos seletores até serem completadas ou fundidas como apelido de uma instituição aprovada."
			summary={
				reserved.isPending
					? "Carregando quantidade..."
					: reserved.isError
						? "Quantidade indisponível"
						: `${total} ${total === 1 ? "instituição incompleta" : "instituições incompletas"}`
			}
			title="Instituições incompletas"
			toolbar={
				<FormField
					id="reserved-institution-search"
					label="Buscar instituição incompleta"
					name="reserved-institution-search"
					onChange={event => {
						setInput(event.currentTarget.value);
						setVisible(PAGE_SIZE);
					}}
					placeholder="Ex: Banco Inter"
					type="text"
					value={input}
				/>
			}
		>
			{pending ? (
				<div className="space-y-3">
					{[0, 1, 2].map(id => (
						<Skeleton className="h-20 w-full rounded-xl" key={id} />
					))}
				</div>
			) : error ? (
				<div className="space-y-3">
					<p role="alert">{error.message}</p>
					<ActionGroup>
						<Button
							onClick={() => {
								if (reserved.isError) void reserved.refetch();
								if (catalog.isError) void catalog.refetch();
							}}
							variant="outline"
						>
							Tentar novamente
						</Button>
					</ActionGroup>
				</div>
			) : filtered?.length ? (
				<>
					{filtered.slice(0, visible).map(institution => (
						<ReservedInstitutionRow
							approvedInstitutions={approved}
							institution={institution}
							key={institution.id}
						/>
					))}
					{filtered.length > visible && (
						<ActionGroup>
							<Button onClick={() => setVisible(value => value + PAGE_SIZE)} variant="outline">
								Mostrar mais ({filtered.length - visible})
							</Button>
						</ActionGroup>
					)}
				</>
			) : (
				<p className="text-muted-foreground text-sm">
					{search ? "Nenhuma instituição encontrada." : "Nenhuma instituição incompleta."}
				</p>
			)}
		</CollapsibleListingSection>
	);
}
