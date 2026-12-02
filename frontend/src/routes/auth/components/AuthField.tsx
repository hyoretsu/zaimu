import type { ComponentProps, ReactNode } from "react";
import { LuCheck } from "react-icons/lu";
import { FormField } from "@/components/ui/FormField";

type AuthFieldProps = Omit<ComponentProps<typeof FormField>, "leading" | "trailing"> & {
	/** Button anchored at the end of the field. */
	action?: ReactNode;
	/** Link shown opposite the label. */
	labelAction?: ReactNode;
	valid?: boolean;
};

export function AuthField({ action, className, labelAction, valid, ...props }: AuthFieldProps) {
	return (
		<div className="zauth-field relative">
			<FormField
				className={`${action ? "pr-20" : "pr-11"} ${className ?? ""}`}
				trailing={
					<span className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-1">
						{valid && (
							<span className="zauth-valid zauth-pop mr-1">
								<LuCheck className="size-3.5" strokeWidth={3} />
							</span>
						)}
						{action}
					</span>
				}
				{...props}
			/>
			{labelAction && <span className="absolute top-0 right-0 flex">{labelAction}</span>}
		</div>
	);
}
