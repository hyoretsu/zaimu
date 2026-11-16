import type { ComponentProps } from "react";
import type { IconType } from "react-icons";
import type { Button } from "./Button";

export interface PageAction {
	/** Pede confirmação inline antes de executar (ações destrutivas e irreversíveis). */
	confirmation?: string;
	disabled?: boolean;
	icon: IconType;
	label: string;
	onClick: () => void;
	variant?: ComponentProps<typeof Button>["variant"];
}
