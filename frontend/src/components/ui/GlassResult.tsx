import type { ReactNode } from "react";
import type { IconType } from "react-icons";

const tones = {
	negative: {
		background: "linear-gradient(160deg,#fb7185,#e11d48)",
		color: "#fb7185",
		glow: "rgba(251,113,133,.45)",
	},
	positive: {
		background: "linear-gradient(160deg,#34d399,#059669)",
		color: "#34d399",
		glow: "rgba(52,211,153,.45)",
	},
} as const;

/** Entrance of the result texts, staggered by `delay` seconds. */
export const glassResultRise = (delay: number) => `zgRise .4s ${delay}s cubic-bezier(.22,.8,.3,1) both`;

/**
 * Animated outcome of a glass dialog step: a popping badge with two expanding rings, the title and description,
 * optional details (`children`) and a bar draining while the result stays on screen.
 */
export function GlassResult({
	barRise = false,
	children,
	description,
	icon: Icon,
	title,
	tone,
}: {
	/** Let the drain bar rise in after the details, as in the transfer decision result. */
	barRise?: boolean;
	children?: ReactNode;
	description: ReactNode;
	icon: IconType;
	title: ReactNode;
	tone: keyof typeof tones;
}) {
	const { background, color, glow } = tones[tone];
	return (
		<div
			className="flex flex-col items-center gap-3.5 px-[22px] pt-[30px] pb-[26px] text-center max-sm:pb-8"
			role="status"
		>
			<div className="relative grid size-[92px] place-items-center">
				{[0.15, 0.45].map(delay => (
					<span
						aria-hidden="true"
						className="absolute inset-1.5 rounded-full border-2"
						key={delay}
						style={{ animation: `zgOkRing 1.1s ${delay}s ease-out both`, borderColor: color }}
					/>
				))}
				<span
					aria-hidden="true"
					className="relative grid size-[76px] place-items-center rounded-full border border-white/25 text-white"
					data-no-icon-motion
					style={{
						animation: "zgOkPop .6s cubic-bezier(.2,1.6,.4,1) both",
						background,
						boxShadow: `inset 0 1px 0 rgba(255,255,255,.3),0 0 48px ${glow}`,
					}}
				>
					<Icon
						className="size-[34px]"
						strokeWidth={2.6}
						style={{ animation: "zgOkIcon .5s .2s cubic-bezier(.2,1.6,.4,1) both" }}
					/>
				</span>
			</div>
			<div className="flex flex-col gap-[5px]" style={{ animation: glassResultRise(0.2) }}>
				<h4 className="m-0 text-[19px] font-extrabold tracking-[-0.02em] text-[#f4f4f8]">{title}</h4>
				<p className="m-0 text-[13.5px] text-pretty text-[#a3a3b4]">{description}</p>
			</div>
			{children}
			<div
				aria-hidden="true"
				className="h-[3px] w-[180px] overflow-hidden rounded-full bg-white/8"
				style={barRise ? { animation: glassResultRise(0.35) } : undefined}
			>
				<span
					className="block h-full origin-left"
					style={{ animation: "zgOkBar 1.9s .3s linear both", background: color }}
				/>
			</div>
		</div>
	);
}
