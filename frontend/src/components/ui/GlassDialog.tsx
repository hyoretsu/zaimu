import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { LuX } from "react-icons/lu";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { DialogClose, DialogContent, DialogDescription, DialogTitle } from "./Dialog";

/** Amber and violet glow behind the glass icon tiles (list rows, dialog headers). */
export const auroraTileGlow =
	"radial-gradient(45% 45% at 78% 22%, color-mix(in oklch, #fbbf24 65%, transparent), transparent 75%),radial-gradient(55% 55% at 25% 85%, oklch(0.55 0.21 285 / .85), transparent 75%)";

/** Glass tile with the aurora glow, holding a row or dialog icon. */
export function AuroraTile({
	children,
	className,
	size = 40,
}: {
	children: ReactNode;
	className?: string;
	size?: number;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative isolate flex shrink-0 items-center justify-center overflow-hidden border border-white/10 bg-white/4 text-[#f4f4f8] shadow-[inset_0_1px_0_rgba(255,255,255,.08)]",
				className,
			)}
			style={{ borderRadius: size >= 42 ? 13 : size >= 40 ? 12 : 11, height: size, width: size }}
		>
			<span
				className="pointer-events-none absolute -inset-[30%] -z-10 blur-[7px]"
				style={{ background: auroraTileGlow }}
			/>
			{children}
		</span>
	);
}

/**
 * Dark glass dialog: a centered card on desktop and a bottom sheet with a grab handle on phones. Pair it with
 * `GlassDialogHeader`, a body using `glassDialogBody` (its fields get the glass look through `zg-form`) and
 * `GlassDialogFooter`.
 */
export function GlassDialogContent({
	children,
	className,
	style,
	onOpenAutoFocus,
	width = 500,
	...props
}: Omit<ComponentProps<typeof DialogContent>, "showCloseButton"> & { width?: number }) {
	const sheet = useMediaQuery("(max-width: 639px)");
	return (
		<DialogContent
			className={cn(
				"zg-dialog gap-0 overflow-hidden border border-white/9 p-0 font-sans text-[#f4f4f8] ring-0 sm:max-w-none",
				sheet
					? "data-open:slide-in-from-bottom data-open:zoom-in-100 top-auto bottom-[calc(100dvh-var(--visible-viewport-center,50dvh)-var(--visible-viewport-height,100dvh)/2)] left-0 max-h-[calc(var(--visible-viewport-height,100dvh)*.92)] w-full max-w-none translate-x-0 translate-y-0 rounded-t-[28px] rounded-b-none border-b-0 duration-300"
					: "rounded-[28px]",
				className,
			)}
			onOpenAutoFocus={event => {
				onOpenAutoFocus?.(event);
				if (sheet && !event.defaultPrevented) {
					// Focus the sheet without opening the keyboard or scrolling fields during its entrance animation.
					event.preventDefault();
					(event.currentTarget as HTMLElement).focus({ preventScroll: true });
				}
			}}
			overlayClassName="bg-black/60 supports-backdrop-filter:backdrop-blur-[3px]"
			showCloseButton={false}
			style={
				{
					background: sheet ? "rgba(20,20,26,.97)" : "rgba(20,20,26,.96)",
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.06),0 40px 80px -30px rgba(0,0,0,.9)",
					...(sheet ? {} : { width: `min(${width}px, calc(100% - 2rem))` }),
					...style,
				} as CSSProperties
			}
			{...props}
		>
			{sheet ? (
				<span
					aria-hidden="true"
					className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-white/18"
				/>
			) : null}
			{children}
		</DialogContent>
	);
}

/** Optional icon tile, title, description and close button of a glass dialog; `badge` follows the title and `actions` precede the close button. */
export function GlassDialogHeader({
	actions,
	badge,
	closeDisabled = false,
	description,
	icon,
	title,
}: {
	actions?: ReactNode;
	badge?: ReactNode;
	closeDisabled?: boolean;
	description?: ReactNode;
	icon?: ReactNode;
	title: ReactNode;
}) {
	return (
		<div className="flex shrink-0 items-start gap-3.5 px-[22px] pt-[22px]" data-slot="dialog-header">
			{icon ? <AuroraTile size={42}>{icon}</AuroraTile> : null}
			<div className="flex min-w-0 flex-1 flex-col gap-[3px]">
				<div className="flex flex-wrap items-center gap-2">
					<DialogTitle className="m-0 text-[19px] leading-[1.2] font-extrabold tracking-[-0.02em] text-[#f4f4f8]">
						{title}
					</DialogTitle>
					{badge}
				</div>
				{description ? (
					<DialogDescription className="m-0 text-[13px] text-pretty text-[#8b8b9e]">
						{description}
					</DialogDescription>
				) : null}
			</div>
			{actions}
			<DialogClose asChild>
				<button
					aria-label="Fechar"
					className={glassHeaderButton}
					disabled={closeDisabled}
					type="button"
				>
					<LuX aria-hidden="true" className="size-4" />
				</button>
			</DialogClose>
		</div>
	);
}

/** Scrollable form area of a glass dialog; `zg-form` restyles the shared fields inside it. */
export const glassDialogBody =
	"zg-form flex min-w-0 flex-col gap-3.5 px-[22px] pt-5 pb-[22px] [animation:zgRise_.4s_.08s_cubic-bezier(.22,.8,.3,1)_both]";

/** Footer bar with the dialog actions, aligned to the end. */
export function GlassDialogFooter({ children, className }: { children: ReactNode; className?: string }) {
	return (
		<div
			className={cn(
				"flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-white/7 bg-white/2 px-[22px] py-3.5 max-sm:pb-6",
				className,
			)}
			data-slot="dialog-footer"
		>
			{children}
		</div>
	);
}

/** Square outlined header button, matching the close button (back, extra header actions). */
export const glassHeaderButton =
	"flex size-[38px] shrink-0 cursor-pointer items-center justify-center rounded-[12px] border border-white/10 bg-white/4 text-[#f4f4f8] transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";

/** Outlined footer button (cancel, back, secondary actions). */
export const glassSecondaryButton =
	"flex h-[42px] cursor-pointer items-center gap-2 rounded-[12px] border border-white/10 bg-white/4 px-4 text-sm font-semibold text-[#e4e4ee] transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";

/** Filled violet footer button (save). */
export const glassPrimaryButton =
	"flex h-[42px] cursor-pointer items-center gap-2 rounded-[12px] border border-white/22 bg-[oklch(0.55_0.21_285)] px-[18px] text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25)] transition-[filter,transform] hover:brightness-110 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:brightness-100";

/** Filled red footer button (delete). */
export const glassDangerButton =
	"flex h-[42px] cursor-pointer items-center gap-2 rounded-[12px] border border-white/20 bg-[oklch(0.58_0.2_15)] px-[18px] text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.2)] transition-[filter,transform] hover:brightness-110 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:brightness-100";
