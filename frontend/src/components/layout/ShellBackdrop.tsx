const blob = (css: object) =>
	({ borderRadius: "50%", pointerEvents: "none", position: "absolute", ...css }) as const;

/** Ambient drifting blobs behind every screen, as in the Zaimu design. */
export function ShellBackdrop() {
	return (
		<>
			<div
				style={blob({
					animation: "zDrift1 22s ease-in-out infinite",
					background: "oklch(0.4 0.08 282 / .12)",
					filter: "blur(120px)",
					height: 640,
					left: "12%",
					top: -220,
					width: 640,
				})}
			/>
			<div
				style={blob({
					animation: "zDrift2 26s ease-in-out infinite",
					background: "oklch(0.5 0.04 85 / .05)",
					filter: "blur(120px)",
					height: 520,
					right: -160,
					top: 520,
					width: 520,
				})}
			/>
			<div
				style={blob({
					animation: "zDrift2 30s ease-in-out infinite",
					background: "oklch(0.4 0.06 290 / .08)",
					filter: "blur(130px)",
					height: 560,
					left: -120,
					top: 1300,
					width: 560,
				})}
			/>
		</>
	);
}

export const shellFont = "'Figtree Variable','Figtree',ui-sans-serif,system-ui,sans-serif";
