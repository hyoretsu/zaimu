import type { CSSProperties, ReactNode } from "react";
import type { TransactionKind } from "./transaction-kinds";

const BILL = (
	<>
		<rect height="30" rx="4" width="58" x="0" y="0" />
		<circle cx="29" cy="15" r="7" />
		<path d="M6 6h6M46 24h6" />
	</>
);

const COIN_STACKS = [
	{ cx: 149, rows: 2, top: 86 },
	{ cx: 173, rows: 4, top: 74 },
	{ cx: 197, rows: 6, top: 60 },
	{ cx: 221, rows: 9, top: 44 },
];

const ART: Record<TransactionKind, ReactNode> = {
	CARD: (
		<g stroke="currentColor" strokeWidth="1.4" transform="translate(-118 -4)">
			<g transform="translate(150 22) rotate(-12)">
				<rect height="58" rx="8" width="92" x="0" y="0" />
				<path d="M0 16h92" />
				<rect height="12" rx="2" width="16" x="10" y="28" />
				<path d="M56 44h24" />
			</g>
			<path d="M262 18c6 4 6 12 0 16M270 12c10 8 10 20 0 28" />
		</g>
	),
	EXPENSE: (
		<g stroke="currentColor" strokeWidth="1.4" transform="translate(-118 -4)">
			<g transform="translate(150 40) rotate(-18)">{BILL}</g>
			<g transform="translate(190 14) rotate(-32)">{BILL}</g>
			<path d="M258 44l18-18M264 26h12v12" />
		</g>
	),
	INCOME: (
		<g stroke="currentColor" strokeWidth="1.4" transform="translate(-118 -4)">
			<g transform="translate(176 6) rotate(14)">{BILL}</g>
			<g transform="translate(150 34) rotate(-6)">{BILL}</g>
			<path d="M120 20v26M110 36l10 10 10-10" />
		</g>
	),
	TRANSFER: (
		<g stroke="currentColor" strokeWidth="1.4" transform="translate(-118 -4)">
			<g transform="translate(140 18)">
				<rect height="36" rx="6" width="54" x="0" y="0" />
				<path d="M0 11h54" />
			</g>
			<g transform="translate(220 46)">
				<rect height="36" rx="6" width="54" x="0" y="0" />
				<path d="M0 11h54" />
			</g>
			<path d="M200 22c14 0 24 6 28 18M222 34l6 6 4-8" />
			<path d="M214 78c-14 0-24-6-28-18M192 66l-6-6-4 8" />
		</g>
	),
	YIELD: (
		<g stroke="currentColor" strokeWidth="1.3" transform="translate(-118 -4)">
			{COIN_STACKS.map(({ cx, rows, top }) => (
				<g key={cx}>
					<ellipse cx={cx} cy={top} rx="9" ry="3" />
					<path d={`M${cx - 9} ${top}V100a9 3 0 0 0 18 0V${top}`} />
					{Array.from({ length: rows }, (_, index) => (
						<path
							d={`M${cx - 9} ${top + 6 * (index + 1)}a9 3 0 0 0 18 0`}
							key={index}
							opacity=".55"
						/>
					))}
				</g>
			))}
			<path d="M136 72L162 56L174 66L226 26" />
			<path d="M214 25l12 1-1 12" />
		</g>
	),
};

/** Line illustration of a transaction kind, drawn over the picker tile. */
export function TypeTileArt({ kind, style }: { kind: TransactionKind; style: CSSProperties }) {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			overflow="visible"
			strokeLinecap="round"
			strokeLinejoin="round"
			style={style}
			viewBox="0 0 300 190"
		>
			{ART[kind]}
		</svg>
	);
}

/** Outline of the Zaimu cat that peeks behind every tile. */
export function TypeTileCat({ style }: { style: CSSProperties }) {
	return (
		<svg aria-hidden="true" fill="none" style={style} viewBox="0 0 445.41 322.16">
			<path
				d="M445.41,105.96c0,22.84-3.45,44.930-9.9,65.83-.25.85-.52,1.68-.8,2.51-5.74,17.86-13.66,34.82-23.48,50.61-26.35,42.38-67.77,72.84-115.68,86.78-6.31,1.83-12.72,3.44-19.23,4.81-16.22,3.39-33.01,5.32-50.25,5.63-1.13,0-2.23.03-3.36.03h-1.21c-.72,0-1.43,0-2.15-.03-28.69-.49-56.19-5.51-81.75-14.33-37.69-13.02-70.91-36.97-94.28-69.28-14.11-19.5-25.19-41.1-32.62-64.21-.28-.83-.55-1.65-.8-2.51C3.45,150.89,0,128.8,0,105.96,0,67.85,9.6,31.85,26.67,0c44.04,15.31,82.24,41.92,110.65,76.09,25.68-8.63,53.26-13.4,82.02-13.62,1.13,0,2.23-.03,3.36-.03s2.23.03,3.36.03c28.6.5,56.01,5.49,81.5,14.26.17-.22.36-.41.52-.63C336.5,41.92,374.69,15.31,418.74,0c17.07,31.85,26.67,67.85,26.67,105.96Z"
				vectorEffect="non-scaling-stroke"
			/>
			<path
				d="M90.68,175.31c-2.18,0-4.38-.65-6.31-1.99-4.99-3.49-6.21-10.37-2.73-15.36,3.64-5.21,11.79-14.52,25.51-18.34,23.76-6.62,42.41,9.19,44.47,11.02,4.55,4.05,4.96,11.02.91,15.57-4.06,4.56-11.03,4.96-15.58.91-.45-.4-11.17-9.78-23.880-6.25-7.08,1.97-11.4,6.94-13.34,9.72-2.15,3.07-5.57,4.71-9.05,4.71Z"
				vectorEffect="non-scaling-stroke"
			/>
			<path
				d="M355.59,175.31c2.18,0,4.38-.65,6.31-1.99,4.99-3.49,6.21-10.37,2.73-15.36-3.64-5.21-11.79-14.52-25.51-18.34-23.76-6.62-42.41,9.19-44.47,11.02-4.55,4.05-4.96,11.02-.91,15.57,4.06,4.56,11.03,4.96,15.58.91.45-.4,11.18-9.78,23.88-6.25,7.08,1.97,11.4,6.94,13.34,9.72,2.15,3.07,5.57,4.71,9.05,4.71Z"
				vectorEffect="non-scaling-stroke"
			/>
			<path
				d="M48.98,53.53c4.24,1.95,13.76,5.66,18.35,8.54,15.32,9.62,25.84,21.22,32.74,30.58-5.55,2.28-11.83,5.41-18.35,9.71-14.14,9.34-26.13,21.96-31.84,30.08.48-25.3-1.38-53.62-.9-78.92Z"
				vectorEffect="non-scaling-stroke"
			/>
			<path
				d="M398.56,132.44c-5.71-8.12-17.7-20.74-31.84-30.08-6.52-4.31-12.8-7.43-18.34-9.71,6.9-9.36,17.41-20.96,32.73-30.58,4.59-2.88,14.11-6.59,18.35-8.54.48,25.3-1.38,53.61-.9,78.91Z"
				vectorEffect="non-scaling-stroke"
			/>
		</svg>
	);
}
