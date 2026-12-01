import { LuEye, LuEyeOff } from "react-icons/lu";
import { cn } from "@/lib/utils";
import { usePrivacyStore } from "@/stores/privacy";

/** Blurs every amount marked with `z-money`; the choice persists on the device. */
export function DashboardPrivacyToggle({ className }: { className?: string }) {
	const hidden = usePrivacyStore(state => state.hideValues);
	const toggle = usePrivacyStore(state => state.toggleHideValues);
	const label = hidden ? "Mostrar valores" : "Ocultar valores";
	const Icon = hidden ? LuEyeOff : LuEye;
	return (
		<button
			aria-label={label}
			aria-pressed={hidden}
			className={cn(
				"flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20",
				className,
			)}
			onClick={toggle}
			title={label}
			type="button"
		>
			<Icon aria-hidden="true" className="dash-pop size-4" key={String(hidden)} />
		</button>
	);
}
