import {
	Alert02Icon,
	CheckmarkCircle02Icon,
	InformationCircleIcon,
	Loading03Icon,
	MultiplicationSignCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type CSSProperties, useSyncExternalStore } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const desktopQuery = "(min-width: 768px) and (hover: hover) and (pointer: fine)";
const subscribe = (callback: () => void) => {
	const media = window.matchMedia(desktopQuery);
	media.addEventListener("change", callback);
	return () => media.removeEventListener("change", callback);
};
const desktopSnapshot = () => window.matchMedia(desktopQuery).matches;

const Toaster = ({ ...props }: ToasterProps) => {
	const desktop = useSyncExternalStore(subscribe, desktopSnapshot, () => false);
	return (
		<Sonner
			className="toaster group"
			icons={{
				error: (
					<HugeiconsIcon className="size-4" icon={MultiplicationSignCircleIcon} strokeWidth={2} />
				),
				info: <HugeiconsIcon className="size-4" icon={InformationCircleIcon} strokeWidth={2} />,
				loading: (
					<HugeiconsIcon className="size-4 animate-spin" icon={Loading03Icon} strokeWidth={2} />
				),
				success: <HugeiconsIcon className="size-4" icon={CheckmarkCircle02Icon} strokeWidth={2} />,
				warning: <HugeiconsIcon className="size-4" icon={Alert02Icon} strokeWidth={2} />,
			}}
			mobileOffset={{ left: "1rem", right: "1rem", top: "calc(1rem + env(safe-area-inset-top))" }}
			style={
				{
					// Dark glass panels of the redesigned UI; rich colors only tint them.
					"--border-radius": "16px",
					"--error-bg": "rgba(46,20,26,.86)",
					"--error-border": "rgba(248,113,113,.32)",
					"--error-text": "#fecaca",
					"--info-bg": "rgba(20,30,46,.86)",
					"--info-border": "rgba(56,189,248,.3)",
					"--info-text": "#bae6fd",
					"--normal-bg": "rgba(24,24,32,.84)",
					"--normal-border": "rgba(255,255,255,.1)",
					"--normal-text": "#f4f4f8",
					"--success-bg": "rgba(18,40,32,.86)",
					"--success-border": "rgba(52,211,153,.3)",
					"--success-text": "#a7f3d0",
					"--toast-close-button-end": "0",
					"--toast-close-button-start": "auto",
					"--toast-close-button-transform": "translate(35%, -35%)",
					"--warning-bg": "rgba(44,32,14,.86)",
					"--warning-border": "rgba(245,158,11,.32)",
					"--warning-text": "#fde68a",
				} as CSSProperties
			}
			theme="dark"
			toastOptions={{
				classNames: {
					closeButton:
						"border-white/12! bg-[rgba(32,32,42,.96)]! text-[#c4c4d2]! backdrop-blur-xl hover:bg-[rgba(48,48,62,1)]! hover:text-[#f4f4f8]!",
					description: "text-[12px]! text-[#a1a1b5]!",
					title: "text-[13px]! font-semibold! tracking-[-0.005em]",
					toast: "cn-toast pointer-events-auto gap-2.5! font-sans! px-4! py-3! shadow-[inset_0_1px_0_rgba(255,255,255,.07),0_24px_48px_-20px_rgba(0,0,0,.85)]! backdrop-blur-xl backdrop-saturate-150 select-none",
				},
				closeButtonAriaLabel: "Fechar notificação",
			}}
			{...props}
			closeButton={desktop}
			position="top-center"
			swipeDirections={["left", "right", "top"]}
			visibleToasts={5}
		/>
	);
};

export { Toaster };
