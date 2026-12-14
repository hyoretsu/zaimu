import { LuPlus } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import type { FinancialInstitutionYieldPolicy } from "@/lib/api";
import { formatLocalDate } from "@/lib/date";
import { cn } from "@/lib/utils";
import { OPEN_START, policyDay, policyTimeline, type YieldAccountType } from "./policy-selection";

export function InstitutionYieldTimeline({
	policies,
	profileId,
	accountType,
	countryCode,
	currency,
	selectedStart,
	onSelect,
	onNew,
}: {
	policies: FinancialInstitutionYieldPolicy[];
	profileId?: string;
	accountType?: YieldAccountType;
	countryCode?: string;
	currency: string;
	/** Start of the period being edited; `undefined` while a new period is being created. */
	selectedStart?: string;
	onSelect: (policy: FinancialInstitutionYieldPolicy) => void;
	onNew: () => void;
}) {
	const timeline = policyTimeline(policies, profileId, countryCode, currency, accountType);
	if (timeline.length === 0) return null;
	return (
		<div className="grid gap-2">
			<ul className="grid gap-1">
				{timeline.map(policy => {
					const start = policyDay(policy.effectiveDate);
					return (
						<li key={start}>
							<Button
								aria-pressed={selectedStart === start}
								className={cn(
									"h-auto w-full justify-start rounded-md px-3 py-2 text-left font-normal whitespace-normal",
									selectedStart === start &&
										"border-primary bg-muted ring-primary font-medium ring-1",
								)}
								onClick={() => onSelect(policy)}
								variant="outline"
							>
								{start === OPEN_START ? "Início" : formatLocalDate(start)}
								{" → "}
								{policy.effectiveUntil
									? formatLocalDate(policyDay(policy.effectiveUntil))
									: "atual"}
							</Button>
						</li>
					);
				})}
			</ul>
			{selectedStart && (
				<Button
					className="justify-self-start"
					onClick={onNew}
					size="sm"
					type="button"
					variant="outline"
				>
					<LuPlus /> Novo período
				</Button>
			)}
		</div>
	);
}
