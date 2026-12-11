import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Centered loading area; `glow` adds the breathing yellow and violet aura behind the cat. */
export function LoaderStage({
	children,
	className,
	glow,
	label,
}: {
	children: ReactNode;
	className?: string;
	glow?: string;
	label: string;
}) {
	return (
		<div
			aria-busy="true"
			aria-label={label}
			className={cn("relative isolate flex items-center justify-center overflow-hidden", className)}
			data-no-icon-motion
			data-zaimu-loader
			role="status"
		>
			{glow ? (
				<span
					aria-hidden="true"
					className="pointer-events-none absolute -z-10 size-[300px] rounded-full blur-[60px]"
					style={{
						animation: `zlGlow ${glow} ease-in-out infinite alternate`,
						background:
							"radial-gradient(45% 45% at 70% 30%, rgba(255,216,102,.55), transparent 70%),radial-gradient(55% 55% at 30% 70%, oklch(0.55 0.21 285 / .9), transparent 72%)",
					}}
				/>
			) : null}
			{children}
		</div>
	);
}
