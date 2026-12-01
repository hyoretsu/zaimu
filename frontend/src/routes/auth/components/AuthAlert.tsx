import { LuCircleAlert, LuCircleCheck } from "react-icons/lu";

export function AuthAlert({ kind = "error", message }: { kind?: "error" | "success"; message: string }) {
	const Icon = kind === "success" ? LuCircleCheck : LuCircleAlert;
	return (
		<div
			className={
				kind === "success"
					? "flex items-start gap-2.5 rounded-2xl border border-emerald-600/20 bg-emerald-500/10 px-3 py-2.5 text-emerald-800 dark:text-emerald-300"
					: "zauth-shake border-destructive/20 bg-destructive/10 text-destructive flex items-start gap-2.5 rounded-2xl border px-3 py-2.5"
			}
			key={message}
			role={kind === "success" ? "status" : "alert"}
		>
			<Icon className="mt-px size-4.5 shrink-0" />
			<p className="text-sm leading-snug">{message}</p>
		</div>
	);
}
