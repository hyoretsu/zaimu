import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

function Card({
	className,
	size = "default",
	variant = "default",
	...props
}: ComponentProps<"div"> & {
	size?: "default" | "sm";
	/** `glass` is the translucent gradient surface of the dashboard and list screens. */
	variant?: "default" | "glass";
}) {
	return (
		<div
			className={cn(
				"group/card bg-card text-card-foreground flex flex-col gap-(--card-spacing) overflow-hidden rounded-[28px] border border-white/7 py-(--card-spacing) text-sm shadow-[inset_0_1px_0_rgba(255,255,255,.08),0_24px_50px_-32px_rgba(0,0,0,.95)] [--card-spacing:--spacing(6)] has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(4)] *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl",
				variant === "glass" &&
					"border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))] backdrop-blur-[32px] backdrop-saturate-150",
				className,
			)}
			data-size={size}
			data-slot="card"
			{...props}
		/>
	);
}

function CardHeader({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"group/card-header @container/card-header grid auto-rows-min items-start gap-2 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
				className,
			)}
			data-slot="card-header"
			{...props}
		/>
	);
}

function CardTitle({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn("font-heading text-base font-medium", className)}
			data-slot="card-title"
			{...props}
		/>
	);
}

function CardDescription({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn("text-muted-foreground text-sm", className)}
			data-slot="card-description"
			{...props}
		/>
	);
}

function CardAction({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
			data-slot="card-action"
			{...props}
		/>
	);
}

function CardContent({ className, ...props }: ComponentProps<"div">) {
	return <div className={cn("px-(--card-spacing)", className)} data-slot="card-content" {...props} />;
}

function CardFooter({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"flex items-center rounded-b-xl px-(--card-spacing) [.border-t]:pt-(--card-spacing)",
				className,
			)}
			data-slot="card-footer"
			{...props}
		/>
	);
}

export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle };
