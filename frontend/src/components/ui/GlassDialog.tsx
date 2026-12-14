import type { ComponentProps, ReactNode } from "react";
import { LuX } from "react-icons/lu";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./Button";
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
 * Zaimu dialog shell without padding, for dialogs that compose `GlassDialogHeader`, a body using
 * `glassDialogBody` and `GlassDialogFooter`. The surface, bottom sheet and focus behavior come from `DialogContent`.
 */
export function GlassDialogContent({
	width = 500,
	...props
}: Omit<ComponentProps<typeof DialogContent>, "flush" | "showCloseButton"> & { width?: number }) {
	return <DialogContent flush showCloseButton={false} width={width} {...props} />;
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
export const glassHeaderButton = buttonVariants({ size: "icon-lg", variant: "outline" });

/** Outlined footer button (cancel, back, secondary actions). */
export const glassSecondaryButton = buttonVariants({ size: "xl", variant: "outline" });

/** Filled violet footer button (save). */
export const glassPrimaryButton = buttonVariants({ size: "xl", variant: "default" });

/** Filled red footer button (delete). */
export const glassDangerButton = buttonVariants({ size: "xl", variant: "destructive" });
