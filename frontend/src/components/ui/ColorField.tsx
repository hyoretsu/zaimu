import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { LuPipette } from "react-icons/lu";
import { Input } from "@/components/ui/Input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { hexToHsv, hsvToHex, parseHexColor } from "@/lib/color";
import { cn } from "@/lib/utils";

interface ColorFieldProps {
	/** Accessible name of the trigger. */
	"aria-label"?: string;
	className?: string;
	disabled?: boolean;
	onChange: (value: string) => void;
	/** Marks the trigger as the active choice. */
	selected?: boolean;
	/** Current `#rrggbb` value; null/undefined shows the empty "pick a colour" state. */
	value: null | string | undefined;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * Colour picker: saturation/brightness area, hue slider and hex input in a popover.
 * The popover is the shared `Popover`, so it flips, shifts and shrinks to fit any viewport.
 * Pointer and keyboard operable (arrow keys move the area, Shift for bigger steps).
 */
export function ColorField({
	"aria-label": ariaLabel = "Escolher cor personalizada",
	className,
	disabled,
	onChange,
	selected,
	value,
}: ColorFieldProps) {
	const [open, setOpen] = useState(false);
	const area = useRef<HTMLDivElement>(null);
	const color = value ?? "#6b7280";
	const hsv = hexToHsv(color);
	const [hex, setHex] = useDebouncedInput(value ?? "", raw => {
		const parsed = parseHexColor(raw);
		if (parsed) onChange(parsed);
	});

	const fromPointer = (event: PointerEvent<HTMLDivElement>) => {
		const bounds = area.current?.getBoundingClientRect();
		if (!bounds) return;
		onChange(
			hsvToHex({
				hue: hsv.hue,
				saturation: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
				value: clamp(1 - (event.clientY - bounds.top) / bounds.height, 0, 1),
			}),
		);
	};

	const fromKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
		const step = event.shiftKey ? 0.1 : 0.01;
		const next = { ...hsv };
		if (event.key === "ArrowLeft") next.saturation -= step;
		else if (event.key === "ArrowRight") next.saturation += step;
		else if (event.key === "ArrowUp") next.value += step;
		else if (event.key === "ArrowDown") next.value -= step;
		else return;
		event.preventDefault();
		onChange(
			hsvToHex({ ...next, saturation: clamp(next.saturation, 0, 1), value: clamp(next.value, 0, 1) }),
		);
	};

	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>
				<button
					aria-label={value ? `${ariaLabel} (${value})` : ariaLabel}
					aria-pressed={selected}
					className={cn(
						"flex size-6 cursor-pointer items-center justify-center rounded-full border text-white disabled:cursor-not-allowed",
						!value && "bg-[conic-gradient(#ef4444,#f59e0b,#22c55e,#06b6d4,#8b5cf6,#ef4444)]",
						selected && "ring-foreground ring-2 ring-offset-2",
						className,
					)}
					disabled={disabled}
					style={value ? { backgroundColor: value } : undefined}
					title="Cor personalizada"
					type="button"
				>
					<LuPipette aria-hidden className="size-3.5 drop-shadow" />
				</button>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-64 gap-3 p-3">
				<div
					aria-label="Saturação e brilho"
					aria-valuemax={100}
					aria-valuemin={0}
					aria-valuenow={Math.round(hsv.value * 100)}
					aria-valuetext={`Saturação ${Math.round(hsv.saturation * 100)}%, brilho ${Math.round(hsv.value * 100)}%`}
					className="focus-visible:ring-ring relative h-36 shrink-0 cursor-crosshair touch-none overflow-hidden rounded-lg border outline-none focus-visible:ring-2"
					onKeyDown={fromKeyboard}
					onPointerDown={event => {
						event.currentTarget.setPointerCapture(event.pointerId);
						fromPointer(event);
					}}
					onPointerMove={event => {
						if (event.currentTarget.hasPointerCapture(event.pointerId)) fromPointer(event);
					}}
					ref={area}
					role="slider"
					style={{
						background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hsvToHex({ hue: hsv.hue, saturation: 1, value: 1 })})`,
					}}
					tabIndex={0}
				>
					<span
						className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
						style={{
							backgroundColor: color,
							left: `${hsv.saturation * 100}%`,
							top: `${(1 - hsv.value) * 100}%`,
						}}
					/>
				</div>
				<input
					aria-label="Matiz"
					className="h-3 w-full cursor-pointer appearance-none rounded-full border bg-[linear-gradient(to_right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)]"
					max={360}
					min={0}
					onChange={event =>
						onChange(
							hsvToHex({
								...hsv,
								hue: Number(event.currentTarget.value),
								saturation: hsv.saturation || 1,
								value: hsv.value || 1,
							}),
						)
					}
					type="range"
					value={Math.round(hsv.hue)}
				/>
				<Input
					aria-label="Cor em hexadecimal"
					autoComplete="off"
					maxLength={7}
					name="color"
					onChange={event => setHex(event.currentTarget.value)}
					placeholder="#0891b2"
					spellCheck={false}
					type="text"
					value={hex}
				/>
			</PopoverContent>
		</Popover>
	);
}
