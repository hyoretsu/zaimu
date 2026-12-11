import { LoaderStage } from "./LoaderStage";
import { LoadingDots } from "./LoadingDots";
import { ZaimuCat } from "./ZaimuCat";

const HOP = "1.2s cubic-bezier(.45,0,.55,1) infinite";

/** 1c "Pulinho": first data load, the cat hopping with its ears flapping over a squashing shadow. */
export function HopLoader({
	className,
	label = "Buscando seus dados",
}: {
	className?: string;
	label?: string;
}) {
	return (
		<LoaderStage className={className} glow="3.4s" label={label}>
			<div className="flex flex-col items-center gap-[22px]">
				<div className="flex flex-col items-center gap-1.5">
					<div style={{ animation: `zlHop ${HOP}`, transformOrigin: "50% 100%" }}>
						<ZaimuCat blink="2.4s" ears="1.2s" width={128} />
					</div>
					<span
						className="h-3 w-24 rounded-[50%]"
						style={{
							animation: `zlShadow ${HOP}`,
							background: "radial-gradient(closest-side, rgba(0,0,0,.75), transparent)",
						}}
					/>
				</div>
				<LoadingDots label={label} />
			</div>
		</LoaderStage>
	);
}
