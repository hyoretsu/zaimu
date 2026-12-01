import { catFace, catOutline } from "@/lib/cat-paths";

/** Headline with the cat peeking in: from the corner of a column on desktop, from the screen edge on mobile. */
export function AuthPanel({ compact = false }: { compact?: boolean }) {
	return (
		<section
			className={
				compact
					? "zauth-panel zauth-panel-compact relative -mx-5 mt-3 grid shrink-0 gap-2 px-5 py-6 lg:hidden"
					: "zauth-panel sticky top-0 hidden h-dvh flex-col p-[clamp(2.5rem,3.6vw,5rem)] lg:flex"
			}
		>
			<div className="relative z-10 grid gap-2 lg:gap-5">
				<p className="zauth-headline">
					Contas, cartões e compras em <span className="zauth-highlight">um só lugar</span>
				</p>
				<p className="max-w-60 text-xs leading-relaxed text-(--za-panel-copy) lg:max-w-100 lg:text-base xl:text-lg">
					Controle financeiro pessoal, sem planilha complicada.
				</p>
			</div>
			<svg aria-hidden="true" className="zauth-linework" fill="none" viewBox="0 0 445.41 322.16">
				<path d={catOutline} vectorEffect="non-scaling-stroke" />
				{catFace.map(shape => (
					<path d={shape} key={shape} vectorEffect="non-scaling-stroke" />
				))}
			</svg>
		</section>
	);
}
