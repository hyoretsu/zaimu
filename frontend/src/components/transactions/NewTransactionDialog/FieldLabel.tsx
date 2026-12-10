import type { ReactNode } from "react";

/** Label row of the dialog fields: name, required marker and the inline validation message. */
export function FieldLabel({
	children,
	error,
	htmlFor,
	id,
	required = false,
	trailing,
}: {
	children: ReactNode;
	/** Shown while the field blocks saving after a save attempt. */
	error?: string | null;
	htmlFor?: string;
	id?: string;
	required?: boolean;
	trailing?: ReactNode;
}) {
	return (
		<div className="flex min-w-0 items-center justify-between gap-2">
			<label
				className="text-[13px] font-semibold text-[#c4c4d2]"
				data-slot="field-label"
				htmlFor={htmlFor}
				id={id}
			>
				{children} {required ? <span className="text-[#ff8a96]">*</span> : null}
			</label>
			<span className="flex items-center gap-2.5">
				<span
					aria-live="polite"
					className="text-xs font-semibold text-[#ff6b81]"
					style={{
						opacity: error ? 1 : 0,
						transform: error ? "none" : "translateY(-3px)",
						transition: "opacity .25s, transform .25s",
					}}
				>
					{error ?? ""}
				</span>
				{trailing}
			</span>
		</div>
	);
}
