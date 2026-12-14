import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type ComponentProps, createContext, useContext } from "react";
import { Button } from "@/components/ui/Button";
import { DialogBody } from "@/components/ui/DialogBody";
import { useDialogHistory } from "@/hooks/use-dialog-history";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRouteDismissableOpen } from "@/hooks/use-route-dismissable-open";
import { useScrollBoundary } from "@/hooks/use-scroll-boundary";
import type { DialogUrl } from "@/lib/dialog-url";
import { cn } from "@/lib/utils";
import { DialogOpenContext, PopupLayerContext } from "./popup-layer-context";

const DialogStackContext = createContext<{
	depth: number;
	dismissTopmost: () => boolean;
	isTopmost: () => boolean;
}>({ depth: 0, dismissTopmost: () => false, isTopmost: () => true });
const DialogContentContext = createContext({ flush: false, showCloseButton: true });

function Dialog({
	modal = false,
	url,
	...props
}: ComponentProps<typeof DialogPrimitive.Root> & { url?: DialogUrl }) {
	const openProps = useRouteDismissableOpen(props);
	const stack = useDialogHistory(openProps.open, openProps.onOpenChange, url);
	return (
		<DialogStackContext.Provider value={stack}>
			<DialogOpenContext.Provider value={openProps.open}>
				<DialogPrimitive.Root data-slot="dialog" modal={modal} {...props} {...openProps} />
			</DialogOpenContext.Provider>
		</DialogStackContext.Provider>
	);
}

function DialogTrigger({ ...props }: ComponentProps<typeof DialogPrimitive.Trigger>) {
	return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: ComponentProps<typeof DialogPrimitive.Portal>) {
	return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: ComponentProps<typeof DialogPrimitive.Close>) {
	return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, style, ref, ...props }: ComponentProps<"div">) {
	const boundaryRef = useScrollBoundary(ref);
	const { depth } = useContext(DialogStackContext);

	return (
		<div
			className={cn(
				"data-open:fade-in-0 data-closed:fade-out-0 data-open:animate-in fixed inset-0 isolate z-50 touch-none bg-black/60 duration-100 data-closed:animate-none supports-backdrop-filter:backdrop-blur-[3px]",
				className,
			)}
			data-slot="dialog-overlay"
			ref={boundaryRef}
			style={{ zIndex: 50 + depth * 2, ...style }}
			{...props}
		/>
	);
}

function DialogContent({
	className,
	children,
	overlayClassName,
	showCloseButton = true,
	flush = false,
	width,
	onEscapeKeyDown,
	onInteractOutside,
	onOpenAutoFocus,
	onFocusOutside,
	ref,
	style,
	...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
	/** Drops the padding and gap so header, body and footer span the full width (see `DialogHeader`). */
	flush?: boolean;
	overlayClassName?: string;
	showCloseButton?: boolean;
	/** Desktop width in px; capped to the viewport. Defaults to `sm:max-w-md`. */
	width?: number;
}) {
	const { depth, dismissTopmost, isTopmost } = useContext(DialogStackContext);
	const sheet = useMediaQuery("(max-width: 639px)");
	const boundaryRef = useScrollBoundary(ref);
	return (
		<DialogPortal>
			<DialogOverlay className={overlayClassName} />
			<DialogPrimitive.Content
				className={cn(
					"dark data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 bg-popover text-popover-foreground data-open:animate-in fixed top-(--visible-viewport-center,50%) left-1/2 z-50 flex max-h-[calc(var(--visible-viewport-height,100dvh)-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-white/9 font-sans text-sm shadow-[inset_0_1px_0_rgba(255,255,255,.06),0_40px_80px_-30px_rgba(0,0,0,.9)] duration-100 outline-none data-closed:animate-none sm:max-w-md [&:has([data-slot=dialog-header])>[data-slot=dialog-close]]:hidden",
					flush ? "zg-dialog gap-0 p-0" : "gap-6 p-6",
					width !== undefined && "sm:max-w-none",
					sheet &&
						"data-open:slide-in-from-bottom data-open:zoom-in-100 top-auto bottom-[calc(100dvh-var(--visible-viewport-center,50dvh)-var(--visible-viewport-height,100dvh)/2)] left-0 max-h-[calc(var(--visible-viewport-height,100dvh)*.92)] w-full max-w-none translate-x-0 translate-y-0 rounded-t-[28px] rounded-b-none border-b-0 duration-300",
					className,
				)}
				data-slot="dialog-content"
				ref={boundaryRef}
				style={{
					zIndex: 51 + depth * 2,
					...(width !== undefined && !sheet ? { width: `min(${width}px, calc(100% - 2rem))` } : {}),
					...style,
				}}
				{...props}
				onEscapeKeyDown={event => {
					onEscapeKeyDown?.(event);
					if (!event.defaultPrevented && dismissTopmost()) event.preventDefault();
				}}
				onFocusOutside={event => {
					event.preventDefault();
					onFocusOutside?.(event);
				}}
				onInteractOutside={event => {
					const target = event.detail.originalEvent.target;
					// Toasts live outside the dialog; interacting with them must not dismiss it.
					if (target instanceof Element && target.closest("[data-sonner-toaster]"))
						event.preventDefault();
					if (!isTopmost()) event.preventDefault();
					onInteractOutside?.(event);
				}}
				onOpenAutoFocus={event => {
					if (!isTopmost()) event.preventDefault();
					onOpenAutoFocus?.(event);
					if (sheet && !event.defaultPrevented) {
						// Focus the sheet without opening the keyboard or scrolling fields during its entrance animation.
						event.preventDefault();
						(event.currentTarget as HTMLElement).focus({ preventScroll: true });
					}
					if (!event.defaultPrevented) {
						// The close button precedes the fields in DOM order; focusing it would open its tooltip.
						// Search fields (data-no-autofocus) are skipped so the mobile keyboard doesn't pop up.
						event.preventDefault();
						const content = event.currentTarget as HTMLElement;
						const target = [
							...content.querySelectorAll<HTMLElement>(
								'[autofocus], input, textarea, select, button, [href], [tabindex]:not([tabindex="-1"])',
							),
						].find(
							el =>
								!el.closest("[data-slot=dialog-close]") &&
								!el.closest("[data-no-autofocus]") &&
								!el.hasAttribute("disabled"),
						);
						(target ?? content).focus({ preventScroll: true });
					}
				}}
			>
				<PopupLayerContext.Provider value={Number(style?.zIndex ?? 51 + depth * 2)}>
					<DialogContentContext.Provider value={{ flush, showCloseButton }}>
						{sheet ? (
							<span
								aria-hidden="true"
								className={cn(
									"mx-auto h-1 w-10 shrink-0 rounded-full bg-white/18",
									flush ? "mt-2.5" : "-mt-3 -mb-3",
								)}
							/>
						) : null}
						{children}
					</DialogContentContext.Provider>
				</PopupLayerContext.Provider>
				{showCloseButton && (
					<DialogPrimitive.Close asChild data-slot="dialog-close">
						<Button
							aria-label="Fechar"
							className="absolute top-4 right-4 cursor-pointer"
							size="icon-sm"
							variant="outline"
						>
							<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
						</Button>
					</DialogPrimitive.Close>
				)}
			</DialogPrimitive.Content>
		</DialogPortal>
	);
}

function DialogHeader({ className, children, ...props }: ComponentProps<"div">) {
	const { showCloseButton } = useContext(DialogContentContext);

	return (
		<div
			className={cn("flex min-w-0 shrink-0 items-start justify-between gap-4", className)}
			data-slot="dialog-header"
			{...props}
		>
			<div className="flex min-w-0 flex-1 flex-col gap-2 wrap-anywhere">{children}</div>
			{showCloseButton && (
				<DialogPrimitive.Close asChild data-slot="dialog-close">
					<Button
						aria-label="Fechar"
						className="shrink-0 cursor-pointer"
						size="icon-sm"
						variant="outline"
					>
						<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
					</Button>
				</DialogPrimitive.Close>
			)}
		</div>
	);
}

function DialogFooter({
	className,
	showCloseButton = false,
	children,
	...props
}: ComponentProps<"div"> & {
	showCloseButton?: boolean;
}) {
	return (
		<div
			className={cn(
				"bg-popover relative z-10 flex shrink-0 flex-wrap items-center justify-end gap-2",
				className,
			)}
			data-slot="dialog-footer"
			{...props}
		>
			{children}
			{showCloseButton && (
				<DialogPrimitive.Close asChild>
					<Button variant="outline">Fechar</Button>
				</DialogPrimitive.Close>
			)}
		</div>
	);
}

function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
	return (
		<DialogPrimitive.Title
			className={cn(
				"font-heading text-[19px] leading-[1.2] font-extrabold tracking-[-0.02em]",
				className,
			)}
			data-slot="dialog-title"
			{...props}
		/>
	);
}

function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
	return (
		<DialogPrimitive.Description
			className={cn(
				"text-muted-foreground *:[a]:hover:text-foreground text-sm *:[a]:underline *:[a]:underline-offset-3",
				className,
			)}
			data-slot="dialog-description"
			{...props}
		/>
	);
}

export {
	Dialog,
	DialogBody,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogOverlay,
	DialogPortal,
	DialogTitle,
	DialogTrigger,
};
