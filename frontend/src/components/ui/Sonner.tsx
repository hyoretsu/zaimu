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

const glass = "rgba(22,22,30,.8)";
const glassBorder = "rgba(255,255,255,.1)";
const glassText = "#f4f4f8";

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
					// Every toast is the same dark glass; its type only colors the icon and the glow (the `--toast-glow` and `--toast-icon` classes below).
					"--border-radius": "16px",
					"--error-bg": glass,
					"--error-border": glassBorder,
					"--error-text": glassText,
					"--info-bg": glass,
					"--info-border": glassBorder,
					"--info-text": glassText,
					"--normal-bg": glass,
					"--normal-border": glassBorder,
					"--normal-text": glassText,
					"--success-bg": glass,
					"--success-border": glassBorder,
					"--success-text": glassText,
					"--toast-close-button-end": "0",
					"--toast-close-button-start": "auto",
					"--toast-close-button-transform": "translate(35%, -35%)",
					"--warning-bg": glass,
					"--warning-border": glassBorder,
					"--warning-text": glassText,
				} as CSSProperties
			}
			theme="dark"
			toastOptions={{
				classNames: {
					closeButton:
						"border-white/12! bg-[rgba(32,32,42,.96)]! text-[#c4c4d2]! backdrop-blur-xl hover:bg-[rgba(48,48,62,1)]! hover:text-[#f4f4f8]!",
					description: "text-[12px]! text-[#a1a1b5]!",
					error: "[--toast-glow:rgb(248_113_113/.26)] [--toast-icon:#f87171]",
					info: "[--toast-glow:rgb(56_189_248/.24)] [--toast-icon:#38bdf8]",
					success: "[--toast-glow:rgb(52_211_153/.24)] [--toast-icon:#34d399]",
					title: "text-[13px]! font-semibold! tracking-[-0.005em]",
					toast: "cn-toast pointer-events-auto isolate gap-3! font-sans! px-4! py-3.5! shadow-[inset_0_1px_0_rgba(255,255,255,.07),0_24px_48px_-20px_rgba(0,0,0,.85)]! backdrop-blur-xl backdrop-saturate-150 select-none before:pointer-events-none before:absolute before:inset-y-0 before:right-0 before:-z-10 before:w-[70%] before:rounded-r-[inherit] before:bg-[radial-gradient(120%_140%_at_100%_50%,var(--toast-glow,oklch(0.6_0.21_285/.3)),transparent_70%)] [&_[data-icon]]:text-[var(--toast-icon,oklch(0.76_0.15_285))] [&_[data-icon]_svg]:size-[18px]!",
					warning: "[--toast-glow:rgb(251_191_36/.22)] [--toast-icon:#fbbf24]",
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
