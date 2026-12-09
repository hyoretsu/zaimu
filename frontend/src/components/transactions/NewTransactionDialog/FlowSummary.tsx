import { LuCircleAlert, LuCircleCheck } from "react-icons/lu";

/** Reminder of the required data shown on the optional steps. */
export function FlowSummary({ ready, text }: { ready: boolean; text: string }) {
	const Icon = ready ? LuCircleCheck : LuCircleAlert;
	return (
		<div
			className="flex items-center gap-2.5 rounded-[14px] px-3.5 py-2.5 text-[13px] font-semibold"
			style={{
				background: ready ? "oklch(0.55 0.21 285 / .12)" : "rgba(255,77,109,.08)",
				border: `1px solid ${ready ? "oklch(0.7 0.18 285 / .3)" : "rgba(255,77,109,.25)"}`,
				color: ready ? "#e9e4ff" : "#ff8a96",
			}}
		>
			<Icon aria-hidden="true" className="size-4 shrink-0" />
			<span className="min-w-0 truncate">{text}</span>
		</div>
	);
}
