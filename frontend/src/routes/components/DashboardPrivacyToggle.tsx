import { LuEye, LuEyeOff } from "react-icons/lu";
import { cn } from "@/lib/utils";
import { usePrivacyStore } from "@/stores/privacy";

/** Blurs every amount marked with `z-money`; the choice persists on the device. */
export function DashboardPrivacyToggle({
	className,
	variant = "hero",
}: {
	className?: string;
	variant?: "header" | "hero";
}) {
	const hidden = usePrivacyStore(state => state.hideValues);
	const toggle = usePrivacyStore(state => state.toggleHideValues);
	const label = hidden ? "Mostrar valores" : "Ocultar valores";
	const Icon = hidden ? LuEyeOff : LuEye;
	const header = variant === "header";
	return (
		<button
			aria-label={label}
			aria-pressed={hidden}
			className={cn(
				"flex shrink-0 cursor-pointer items-center justify-center p-0",
				header
					? "size-[46px] rounded-[14px] border border-white/12 bg-white/5 text-[#f4f4f8] backdrop-blur-lg transition-[transform,border-color] duration-200 hover:-translate-y-px hover:border-white/30"
					: "size-[38px] rounded-xl border border-white/20 bg-white/10 text-white transition-colors duration-200 hover:bg-white/18",
				className,
			)}
			onClick={toggle}
			title={label}
			type="button"
		>
			<Icon
				aria-hidden="true"
				key={String(hidden)}
				size={header ? 18 : 17}
				style={{ animation: "zPop .35s ease" }}
			/>
		</button>
	);
}
