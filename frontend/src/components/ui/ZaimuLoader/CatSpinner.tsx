import { cn } from "@/lib/utils";
import { ZaimuCat } from "./ZaimuCat";

/**
 * Compact loader for buttons, toasts and sections: a violet-to-yellow ring spinning around the blinking cat.
 * Decorative: it sits next to the text that says what is loading. The default 24px fits buttons; 48px a section.
 */
export function CatSpinner({ className, size = 24 }: { className?: string; size?: number }) {
	return (
		<span
			aria-hidden="true"
			className={cn("relative grid shrink-0 place-items-center", className)}
			data-no-icon-motion
			data-zaimu-loader
			style={{ height: size, width: size }}
		>
			<span
				className="absolute inset-0 rounded-full"
				style={{
					animation: "zlSpin 1s linear infinite",
					background:
						"conic-gradient(from 0deg, transparent 0deg, oklch(0.62 0.2 285) 160deg, #ffd866 260deg, transparent 270deg)",
					mask: "radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px))",
					WebkitMask:
						"radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px))",
				}}
			/>
			<ZaimuCat blink="2.6s" width={size * 0.625} />
		</span>
	);
}
