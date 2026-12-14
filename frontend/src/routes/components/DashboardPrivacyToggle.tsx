import { LuEye, LuEyeOff } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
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
		<Button
			aria-label={label}
			aria-pressed={hidden}
			className={className}
			onClick={toggle}
			size={header ? "icon-2xl" : "icon-lg"}
			title={label}
			variant="outline"
		>
			<Icon
				aria-hidden="true"
				key={String(hidden)}
				size={header ? 18 : 17}
				style={{ animation: "zPop .35s ease" }}
			/>
		</Button>
	);
}
