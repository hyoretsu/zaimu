import { LoaderStage } from "./LoaderStage";
import { LoadingDots } from "./LoadingDots";
import { ZaimuCat } from "./ZaimuCat";

/** 1b "Órbita": route change, a violet-to-yellow arc orbiting the cat. */
export function OrbitLoader({ className, label = "Carregando" }: { className?: string; label?: string }) {
	return (
		<LoaderStage className={className} label={label}>
			<div className="flex flex-col items-center gap-7">
				<div className="relative grid size-[176px] place-items-center">
					<span className="absolute inset-0 rounded-full border border-white/7" />
					<span
						className="absolute inset-0 rounded-full"
						style={{
							animation: "zlSpin 1.4s linear infinite",
							background:
								"conic-gradient(from 0deg, transparent 0deg, oklch(0.55 0.21 285) 140deg, #ffd866 250deg, transparent 260deg)",
							mask: "radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))",
							WebkitMask:
								"radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))",
						}}
					/>
					<span
						className="absolute inset-[22px] rounded-full"
						style={{
							background:
								"radial-gradient(circle, oklch(0.55 0.21 285 / .28), transparent 70%)",
						}}
					/>
					<ZaimuCat blink="3.6s" width={104} />
				</div>
				<LoadingDots label={label} />
			</div>
		</LoaderStage>
	);
}
