import { useQuery } from "@tanstack/react-query";
import type { Option } from "@/components/ui/CustomSelect";
import { dataService } from "@/lib/dataService";
import { getFinancialAccountOptionLabel } from "@/lib/financial-account";
import { useCacheIdentity } from "@/lib/query-cache";
import { useAuthStore } from "@/stores/auth";

const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

/** Rows carry `ownerId` when the active view includes other people's data; rules may only target the user's own. */
const isOwn = (row: object, userId: string | undefined) => {
	const ownerId = (row as { ownerId?: string }).ownerId;
	return !ownerId || ownerId === userId;
};

/** The API caps pages at 100 rows, so follow the cursor until every tag is loaded. */
async function getAllCategories() {
	const items: Awaited<ReturnType<typeof dataService.categories.getPage>>["items"] = [];
	let cursor: string | undefined;
	do {
		const page = await dataService.categories.getPage({ cursor, limit: 100 });
		items.push(...page.items);
		cursor = page.hasMore ? (page.nextCursor ?? undefined) : undefined;
	} while (cursor);
	return { items };
}

/** Options the sharer can point a rule at: their own institutions, accounts, loans and tags. */
export function useShareTargets(enabled: boolean) {
	const identity = useCacheIdentity();
	const userId = useAuthStore(state => state.user?.id);
	const key = (name: string) => ["identity", identity, "share-targets", name];
	const institutions = useQuery({
		enabled,
		queryFn: () => dataService.financialInstitutions.getAll(),
		queryKey: key("institutions"),
	});
	const accounts = useQuery({
		enabled,
		queryFn: () => dataService.accounts.getAllIncludingHidden(),
		queryKey: key("accounts"),
	});
	const loans = useQuery({ enabled, queryFn: () => dataService.loans.getAll(), queryKey: key("loans") });
	const tags = useQuery({
		enabled,
		queryFn: getAllCategories,
		queryKey: key("tags"),
	});
	const options = {
		entities: [
			...(accounts.data ?? [])
				.filter(account => isOwn(account, userId))
				.map(account => ({
					label: getFinancialAccountOptionLabel(account),
					value: `FINANCIAL_ACCOUNT:${account.id}`,
				})),
			...(loans.data ?? [])
				.filter(loan => isOwn(loan, userId))
				.map(loan => ({ label: `Empréstimo ${loan.lender}`, value: `LOAN:${loan.id}` })),
		].sort((left, right) => collator.compare(left.label, right.label)) satisfies Option[],
		institutions: (institutions.data ?? []).map(institution => ({
			label: institution.name,
			value: institution.id,
		})) satisfies Option[],
		tags: (tags.data?.items ?? [])
			.filter(tag => isOwn(tag, userId))
			.map(tag => ({ label: tag.name, value: tag.id })) satisfies Option[],
	};
	return {
		isError: institutions.isError || accounts.isError || loans.isError || tags.isError,
		isPending: institutions.isPending || accounts.isPending || loans.isPending || tags.isPending,
		options,
		retry: () => {
			void institutions.refetch();
			void accounts.refetch();
			void loans.refetch();
			void tags.refetch();
		},
	};
}
