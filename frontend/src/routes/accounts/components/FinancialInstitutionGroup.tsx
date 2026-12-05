import type { CSSProperties } from "react";
import { LuLandmark, LuList, LuWalletCards } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { InstitutionLogo } from "@/components/institution-logo";
import { OwnerBadge, useOwnerAccent } from "@/components/sharing";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { AppBadge } from "@/components/ui/AppBadge";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/Dialog";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import type { FinancialAccount, FinancialInstitution } from "@/lib/api";
import { getFinancialAccountMoneyPositions } from "@/lib/financial-account";
import { CreateFinancialAccountDialog } from "./CreateFinancialAccountDialog";
import { FinancialAccountCard } from "./FinancialAccountCard";
import { FinancialAccountStatementDialog } from "./FinancialAccountStatementDialog";
import { InstitutionActions } from "./InstitutionActions";
import { InstitutionFloatingActions } from "./InstitutionFloatingActions";

export function FinancialInstitutionGroup({
	accounts,
	groupId,
	institution,
	institutions,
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
	const listOpen = openInstitutionId === groupId && !hasStatement;
	const balances = accounts.flatMap(getFinancialAccountMoneyPositions);
	const allReadOnly = accounts.every(account => account.access === "VIEW");
	const owners = new Set(accounts.map(account => account.ownerId ?? ""));
	const groupOwnerId = owners.size === 1 ? [...owners][0] : "";
	const groupAccess = accounts[0]?.access;
	const sharedGroup = Boolean(groupOwnerId) && groupAccess !== undefined && groupAccess !== "OWNER";
	const Icon = institution ? LuLandmark : LuWalletCards;
	const title = institution?.name ?? "Sem instituição";

	return (
		<article
			className={`bg-card shadow-card ${sharedGroup ? "hover:border-y-primary/30 hover:border-r-primary/30" : "hover:border-primary/30"} flex min-w-0 flex-col gap-4 rounded-2xl border p-5 transition hover:-translate-y-0.5 ${sharedGroup ? `border-l-4 ${accentOf(groupOwnerId).stripe}` : ""}`}
		>
			<div className="flex min-w-0 items-start justify-between gap-3">
				<div className="flex min-w-0 items-center gap-3">
					<span className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-2xl">
						<InstitutionLogo
							className="size-5"
							fallback={Icon}
							logoClassName="size-7"
							logoUrl={institution?.logoUrl}
						/>
					</span>
					<div className="min-w-0">
						<h2 className="truncate text-lg font-bold">{title}</h2>
						<div className="mt-1 flex flex-wrap items-center gap-1.5">
							<AppBadge variant="secondary">
								{accounts.length} {accounts.length === 1 ? "conta" : "contas"}
							</AppBadge>
							{sharedGroup && (
								<OwnerBadge access={groupAccess ?? "OWNER"} ownerId={groupOwnerId} />
							)}
						</div>
					</div>
				</div>
				<ActionGroup className="shrink-0 justify-end">
					{institution && !allReadOnly && (
						<InstitutionActions institution={institution} onDelete={onDeleteInstitution} />
					)}
				</ActionGroup>
			</div>
			<div className="border-border/70 border-t pt-4">
				<p className="text-muted-foreground text-xs">Saldos</p>
				<p className="mt-1 text-2xl font-bold">
					<PreferredMoneyAmount values={balances} />
				</p>
			</div>
			<div className="grid gap-2 [&>button]:w-full">
				{!allReadOnly && (
					<CreateFinancialAccountDialog
						contextual
						defaultInstitutionId={institution?.id ?? null}
						institutions={institutions}
						onCreate={onCreate}
						pending={pending}
						rewardAccounts={rewardAccounts}
					/>
				)}
				<Button
					className="w-full cursor-pointer"
					onClick={() =>
						hasStatement ? setStatementAccountId(singleAccount.id) : setOpenInstitutionId(groupId)
					}
					size="sm"
					variant="outline"
				>
					<LuList /> Ver contas
				</Button>
			</div>
			<Dialog
				onOpenChange={open => setOpenInstitutionId(open ? groupId : null)}
				open={listOpen}
				url={{ clear: [], parameter: "institutionId", value: groupId }}
			>
				<DialogContent className="w-max gap-4 sm:max-w-[calc(100%-2rem)]">
					<DialogHeader>
						<DialogTitle>{title}</DialogTitle>
					</DialogHeader>
					<DialogBody>
						<div
							className="grid grid-cols-2 gap-2 pb-20 sm:[grid-template-columns:repeat(var(--columns),20rem)] sm:gap-4"
							style={{ "--columns": Math.min(accounts.length, 3) } as CSSProperties}
						>
							{accounts.map(account => (
								<FinancialAccountCard
									account={account}
									compact
									hideOwnerStripe
									institutions={institutions}
									key={account.id}
									onDelete={() => onDelete(account)}
									onHide={() => onHide(account)}
									onUpdate={onUpdate}
									rewardAccounts={rewardAccounts}
								/>
							))}
						</div>
					</DialogBody>
					{!allReadOnly && (
						<InstitutionFloatingActions
							institution={institution}
							institutions={institutions}
							onCreate={onCreate}
							pending={pending}
							rewardAccounts={rewardAccounts}
						/>
					)}
				</DialogContent>
			</Dialog>
			{hasStatement && (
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
		</article>
	);
}
