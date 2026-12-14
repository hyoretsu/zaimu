import { useOwnerAccent } from "@/components/sharing";
import { buttonVariants } from "@/components/ui/Button";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import type { FinancialAccount, FinancialInstitution } from "@/lib/api";
import { getFinancialAccountMoneyPositions } from "@/lib/financial-account";
import { CreateFinancialAccountDialog } from "../CreateFinancialAccountDialog";
import { FinancialAccountCard } from "../FinancialAccountCard";
import { FinancialAccountStatementDialog } from "../FinancialAccountStatementDialog";
import { InstitutionActions } from "../InstitutionActions";
import { InstitutionAccountsDialog } from "./InstitutionAccountsDialog";
import { InstitutionDialogActions } from "./InstitutionDialogActions";
import { InstitutionGroupCard } from "./InstitutionGroupCard";
import { InstitutionGroupRow } from "./InstitutionGroupRow";
import type { InstitutionGroupSummary } from "./types";

/**
 * One institution (or the accounts without one): a card on desktop, a list row on phones, and the dialog with all
 * its accounts. A desktop card holding a single account with a statement opens that statement directly.
 */
export function FinancialInstitutionGroup({
	accounts,
	groupId,
	institution,
	institutions,
	mobile,
	onCreate,
	onDelete,
	onHide,
	onUpdate,
	onDeleteInstitution,
	pending,
	rewardAccounts,
}: {
	accounts: FinancialAccount[];
	groupId: string;
	institution: FinancialInstitution | null;
	institutions: FinancialInstitution[];
	mobile: boolean;
	onCreate: Parameters<typeof CreateFinancialAccountDialog>[0]["onCreate"];
	onDelete: (account: FinancialAccount) => void | Promise<void>;
	onHide: (account: FinancialAccount) => void;
	onUpdate: NonNullable<Parameters<typeof CreateFinancialAccountDialog>[0]["onUpdate"]>;

	onDeleteInstitution: (institution: FinancialInstitution) => Promise<unknown>;
	pending: boolean;
	rewardAccounts: FinancialAccount[];
}) {
	const accentOf = useOwnerAccent();
	const [openInstitutionId, setOpenInstitutionId] = useUrlModalSelection("institutionId");
	const singleAccount = accounts.length === 1 ? accounts[0] : null;
	const [statementAccountId, setStatementAccountId] = useUrlModalSelection("statementAccountId", [
		`account.${singleAccount?.id}.transactions.groups`,
	]);
	const hasStatement =
		singleAccount !== null &&
		singleAccount.type !== "CREDIT_CARD" &&
		(singleAccount.type !== "REWARDS" || singleAccount.rewardsAccount?.kind === "CASHBACK");
	// Phones always open the institution sheet, which also holds the institution's own actions.
	const listOpen = openInstitutionId === groupId && (mobile || !hasStatement);
	const allReadOnly = accounts.every(account => account.access === "VIEW");
	const owners = new Set(accounts.map(account => account.ownerId ?? ""));
	const groupOwnerId = owners.size === 1 ? [...owners][0] : "";
	const groupAccess = accounts[0]?.access;
	const sharedGroup = Boolean(groupOwnerId) && groupAccess !== undefined && groupAccess !== "OWNER";
	const group: InstitutionGroupSummary = {
		accounts,
		balances: accounts.flatMap(getFinancialAccountMoneyPositions),
		institution,
		sharedOwner:
			sharedGroup && groupAccess
				? { access: groupAccess, ownerId: groupOwnerId, stripe: accentOf(groupOwnerId).stripe }
				: null,
		title: institution?.name ?? "Sem instituição",
	};
	const institutionActions =
		institution && !allReadOnly ? (
			<InstitutionActions
				institution={institution}
				layout={mobile ? "row" : "icons"}
				onDelete={onDeleteInstitution}
			/>
		) : null;

	return (
		<>
			{mobile ? (
				<InstitutionGroupRow group={group} onOpen={() => setOpenInstitutionId(groupId)} />
			) : (
				<InstitutionGroupCard
					actions={institutionActions}
					create={
						allReadOnly ? null : (
							<CreateFinancialAccountDialog
								contextual
								defaultInstitutionId={institution?.id ?? null}
								institutions={institutions}
								onCreate={onCreate}
								pending={pending}
								rewardAccounts={rewardAccounts}
								triggerClassName={buttonVariants({
									className: "h-10 w-full text-[13.5px]",
									size: "xl",
									variant: "outline",
								})}
							/>
						)
					}
					group={group}
					onOpen={() =>
						hasStatement ? setStatementAccountId(singleAccount.id) : setOpenInstitutionId(groupId)
					}
					single={hasStatement}
				/>
			)}
			<InstitutionAccountsDialog
				actions={mobile ? institutionActions : undefined}
				footer={
					allReadOnly ? undefined : (
						<InstitutionDialogActions
							institution={institution}
							institutions={institutions}
							mobile={mobile}
							onCreate={onCreate}
							pending={pending}
							rewardAccounts={rewardAccounts}
						/>
					)
				}
				group={group}
				groupId={groupId}
				mobile={mobile}
				onOpenChange={open => setOpenInstitutionId(open ? groupId : null)}
				open={listOpen}
			>
				{accounts.map(account => (
					<FinancialAccountCard
						account={account}
						hideOwnerStripe
						institutions={institutions}
						key={account.id}
						onDelete={() => onDelete(account)}
						onHide={() => onHide(account)}
						onUpdate={onUpdate}
						rewardAccounts={rewardAccounts}
					/>
				))}
			</InstitutionAccountsDialog>
			{/* While the phone sheet is open its own account card owns the statement dialog. */}
			{hasStatement && !(mobile && listOpen) && (
				<FinancialAccountStatementDialog
					account={singleAccount}
					institutions={institutions}
					onDelete={() => onDelete(singleAccount)}
					onHide={() => onHide(singleAccount)}
					onOpenChange={open => setStatementAccountId(open ? singleAccount.id : null)}
					onUpdate={onUpdate}
					open={statementAccountId === singleAccount.id}
					rewardAccounts={rewardAccounts}
				/>
			)}
		</>
	);
}
