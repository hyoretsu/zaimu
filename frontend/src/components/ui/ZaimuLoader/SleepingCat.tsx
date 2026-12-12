import { ZaimuCat } from "./ZaimuCat";

/**
 * Decorative state of a service that stopped answering: the cat sleeps with "z"s drifting up, and `awake` opens its
 * eyes inside the spinning ring while a new attempt runs. Both states take the same space.
 */
export function SleepingCat({ awake = false }: { awake?: boolean }) {
	return (
		<div
			aria-hidden="true"
			className="relative isolate grid size-[176px] place-items-center"
			data-no-icon-motion
			data-zaimu-loader
		>
			<span
				className="pointer-events-none absolute -inset-[50px] -z-10 rounded-full blur-[50px]"
				style={{
					animation: "zlGlow 3.4s ease-in-out infinite alternate",
					background:
						"radial-gradient(45% 45% at 70% 30%, rgba(255,216,102,.4), transparent 70%),radial-gradient(55% 55% at 30% 70%, oklch(0.55 0.21 285 / .85), transparent 72%)",
				}}
			/>
			<span className="absolute inset-0 rounded-full border border-white/8 bg-black/25" />
			{awake ? (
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
			) : (
				["0s", ".9s", "1.8s"].map((delay, index) => (
					<span
						className="absolute top-[34px] font-extrabold text-[#ffd866]"
						key={delay}
						style={{
							animation: `zlSnooze 2.7s ${delay} ease-out infinite both`,
							fontSize: 14 + index * 4,
							right: 30 - index * 10,
						}}
					>
						z
					</span>
				))
			)}
			<div style={{ animation: "zlBreath 2.8s ease-in-out infinite alternate" }}>
				<ZaimuCat asleep={!awake} blink="2.4s" width={104} />
			</div>
		</div>
	);
}
