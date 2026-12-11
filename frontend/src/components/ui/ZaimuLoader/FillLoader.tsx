import { LoaderStage } from "./LoaderStage";
import { LoadingDots } from "./LoadingDots";
import { ZaimuCat } from "./ZaimuCat";

const FILL = "2.6s cubic-bezier(.6,0,.3,1) infinite";

/** The cat outline filling up with color from the bottom, over and over. */
export function FillingCat({ width }: { width: number }) {
	return (
		<span className="relative block" data-no-icon-motion data-zaimu-loader>
			<ZaimuCat ghost width={width} />
			<span className="absolute inset-0" style={{ animation: `zlFill ${FILL}` }}>
				<ZaimuCat width={width} />
			</span>
		</span>
	);
}

/** 1d "Enchendo": imports and synchronization, the cat filling up above a matching progress bar. */
export function FillLoader({
	className,
	label = "Sincronizando contas",
}: {
	className?: string;
	label?: string;
}) {
	return (
		<LoaderStage className={className} label={label}>
			<div className="flex flex-col items-center gap-7">
				<FillingCat width={150} />
				<div className="flex flex-col items-center gap-2.5">
					<LoadingDots label={label} />
					<div className="h-1 w-40 overflow-hidden rounded-full bg-white/7">
						<span
							className="block h-full origin-left rounded-full"
							style={{
								animation: `zlBar ${FILL}`,
								background: "linear-gradient(90deg,oklch(0.55 0.21 285),#ffd866)",
							}}
						/>
					</div>
				</div>
			</div>
		</LoaderStage>
	);
}
