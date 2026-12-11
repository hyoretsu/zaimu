/** Loader caption followed by three bouncing dots. */
export function LoadingDots({ label }: { label: string }) {
	return (
		<p className="m-0 flex items-end gap-0.5 text-sm font-semibold tracking-[.01em] text-[#c4c4d2]">
			{label}
			<span aria-hidden="true" className="ml-0.5 inline-flex gap-[3px]">
				{["0s", ".2s", ".4s"].map(delay => (
					<span
						className="size-1 rounded-full bg-current"
						key={delay}
						style={{ animation: `zlDot 1.2s ${delay} infinite` }}
					/>
				))}
			</span>
		</p>
	);
}
