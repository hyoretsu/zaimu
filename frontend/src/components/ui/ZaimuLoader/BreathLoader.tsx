import { LoaderStage } from "./LoaderStage";
import { LoadingDots } from "./LoadingDots";
import { ZaimuCat } from "./ZaimuCat";

/** 1a "Respiro": full-screen splash, the cat breathing over a soft aura. */
export function BreathLoader({ className, label = "Carregando" }: { className?: string; label?: string }) {
	return (
		<LoaderStage className={className} glow="2.8s" label={label}>
			<div className="flex flex-col items-center gap-[30px]">
				<div style={{ animation: "zlBreath 2.8s ease-in-out infinite alternate" }}>
					<ZaimuCat blink="3.6s" width={150} />
				</div>
				<LoadingDots label={label} />
			</div>
		</LoaderStage>
	);
}
