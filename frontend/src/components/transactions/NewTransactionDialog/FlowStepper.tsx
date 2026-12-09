import { LuCheck } from "react-icons/lu";
import { ACCENT } from "./transaction-kinds";

export interface FlowStep {
	done: boolean;
	label: string;
	required: boolean;
}

/** Numbered steps with their completion state and a progress bar; every step stays reachable. */
export function FlowStepper({
	current,
	onStepChange,
	steps,
}: {
	current: number;
	onStepChange: (step: number) => void;
	steps: FlowStep[];
}) {
	return (
		<div className="flex flex-col gap-3">
			<div
				className="grid gap-2"
				style={{ gridTemplateColumns: `repeat(${steps.length},minmax(0,1fr))` }}
			>
				{steps.map((step, index) => {
					const number = index + 1;
					const active = current === number;
					const done = !active && step.done;
					return (
						<button
							aria-current={active ? "step" : undefined}
							className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left"
							key={step.label}
							onClick={() => onStepChange(number)}
							type="button"
						>
							<span
								className="flex size-[30px] shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold"
								style={{
									background: done
										? ACCENT
										: active
											? "oklch(0.55 0.21 285 / .25)"
											: "rgba(255,255,255,.05)",
									border: `1.5px solid ${active || done ? "oklch(0.7 0.18 285 / .85)" : "rgba(255,255,255,.1)"}`,
									boxShadow: active ? "0 0 0 4px oklch(0.55 0.21 285 / .16)" : "none",
									color: active || done ? "#fff" : "#8b8b9e",
									transition: "all .3s",
								}}
							>
								{done ? (
									<LuCheck aria-hidden="true" className="size-3.5" strokeWidth={3} />
								) : (
									number
								)}
							</span>
							<span className="flex min-w-0 flex-col gap-px">
								<span
									className="truncate text-[13px] font-bold"
									style={{ color: active ? "#fff" : "#c4c4d2" }}
								>
									{step.label}
								</span>
								<span
									className="text-[11px] font-semibold"
									style={{ color: step.required ? "#ff8a96" : "#75758a" }}
								>
									{step.required ? "Obrigatório" : "Opcional"}
								</span>
							</span>
						</button>
					);
				})}
			</div>
			<div className="h-1 overflow-hidden rounded-full bg-white/7">
				<div
					className="h-full rounded-full"
					style={{
						background: "linear-gradient(90deg,#a78bfa,#7c3aed)",
						transition: "width .5s cubic-bezier(.22,.8,.3,1)",
						width: `${(current / steps.length) * 100}%`,
					}}
				/>
			</div>
		</div>
	);
}
