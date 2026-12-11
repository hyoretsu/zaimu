import { LuArrowLeftRight, LuCheck, LuX } from "react-icons/lu";
import { suggestionSideTitle } from "./SuggestionSideCard";
import type { TransferSuggestionOutcome, TransferSuggestionPair } from "./types";

const results = {
	accepted: {
		background: "linear-gradient(160deg,#34d399,#059669)",
		color: "#34d399",
		description: "As duas transações agora formam uma única transferência.",
		glow: "rgba(52,211,153,.45)",
		Icon: LuCheck,
		title: "Transferência combinada",
	},
	rejected: {
		background: "linear-gradient(160deg,#fb7185,#e11d48)",
		color: "#fb7185",
		description: "Este par não será sugerido novamente.",
		glow: "rgba(251,113,133,.45)",
		Icon: LuX,
		title: "Sugestão recusada",
	},
} as const;

const rise = (delay: number) => `zgRise .4s ${delay}s cubic-bezier(.22,.8,.3,1) both`;

/** Animated confirmation shown after a pair is combined or refused, with a bar draining until it closes. */
export function SuggestionResult({
	outcome,
	pair,
}: {
	outcome: TransferSuggestionOutcome;
	pair: TransferSuggestionPair;
}) {
	const { background, color, description, glow, Icon, title } = results[outcome];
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
			<div className="flex flex-col gap-[5px]" style={{ animation: rise(0.2) }}>
				<h4 className="m-0 text-[19px] font-extrabold tracking-[-0.02em] text-[#f4f4f8]">{title}</h4>
				<p className="m-0 text-[13.5px] text-pretty text-[#a3a3b4]">{description}</p>
			</div>
			<div
				className="flex max-w-full items-center gap-2 rounded-[12px] border border-white/8 bg-white/[.035] px-3 py-2 text-[12.5px] text-[#c4c4d2]"
				style={{ animation: rise(0.3) }}
			>
				<span className="min-w-0 truncate">{suggestionSideTitle(pair.transaction)}</span>
				<LuArrowLeftRight aria-hidden="true" className="size-[13px] shrink-0 text-[#f4f4f8]" />
				<span className="min-w-0 truncate">{suggestionSideTitle(pair.counterpart)}</span>
			</div>
			<div
				aria-hidden="true"
				className="h-[3px] w-[180px] overflow-hidden rounded-full bg-white/8"
				style={{ animation: rise(0.35) }}
			>
				<span
					className="block h-full origin-left"
					style={{ animation: "zgOkBar 1.9s .3s linear both", background: color }}
				/>
			</div>
		</div>
	);
}
