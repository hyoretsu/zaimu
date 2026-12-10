import { type ReactNode, useEffect, useRef } from "react";
import { CustomSelectPopover } from "./CustomSelectPopover";

export interface Option {
	disabled?: boolean;
	keywords?: string[];
	label: string;
	special?: boolean;
	value: string;
}

export function CustomSelect({
	autoSelectSingle = true,
	className,
	disabled,
	isLoading = false,
	initialScrollValue,
	error,
	onRetry,
	onOpenChange,
	hideLabel,
	icon,
	label,
	onValueChange,
	options,
	placeholder,
	required,
	searchable = false,
	sortOptions = true,
	value,
	values,
	variant = "default",
}: {
	autoSelectSingle?: boolean;
	className?: string;
	disabled?: boolean;
	isLoading?: boolean;
	initialScrollValue?: string;
	error?: string;
	onRetry?: () => void;
	onOpenChange?: (open: boolean) => void;
	hideLabel?: boolean;
	/** Leading icon of the glass trigger. */
	icon?: ReactNode;
	label: string;
	onValueChange: (value: string) => void;
	options: Option[];
	placeholder: string;
	required?: boolean;
	searchable?: boolean;
	sortOptions?: boolean;
	value?: string;
	values?: string[];
	/** `glass` matches the dark glass surfaces (filters, flow dialogs). */
	variant?: "default" | "glass";
}) {
	const clearedOptions = useRef<string | undefined>(undefined);
	const enabledOptions = options.filter(option => !option.disabled);
	const optionValues = JSON.stringify(enabledOptions.map(option => option.value).sort());
	const singleOptionValue = enabledOptions.length === 1 ? enabledOptions[0]!.value : undefined;
	const hasValidSelection = enabledOptions.some(option => option.value === value);

	useEffect(() => {
		if (!autoSelectSingle || disabled || isLoading || error || values !== undefined || hasValidSelection)
			return;
		if (clearedOptions.current === optionValues) return;
		if (singleOptionValue !== undefined) onValueChange(singleOptionValue);
	}, [
		autoSelectSingle,
		disabled,
		error,
		hasValidSelection,
		isLoading,
		onValueChange,
		optionValues,
		singleOptionValue,
		values,
	]);

	const displayedOptions = options.toSorted((left, right) => {
		if (left.special !== right.special) return left.special ? -1 : 1;
		return sortOptions ? left.label.localeCompare(right.label, "pt-BR", { sensitivity: "base" }) : 0;
	});

	// Keep the list open when dismissing the mobile keyboard resizes the viewport.
	return (
		<CustomSelectPopover
			className={className}
			disabled={disabled}
			error={error}
			hideLabel={hideLabel}
			icon={icon}
			initialScrollValue={initialScrollValue}
			isLoading={isLoading}
			label={label}
			onOpenChange={onOpenChange}
			onRetry={onRetry}
			onValueChange={nextValue => {
				if (values !== undefined) {
					onValueChange(nextValue);
					return;
				}
				const clearing = nextValue === value;
				clearedOptions.current = clearing ? optionValues : undefined;
				onValueChange(clearing ? "" : nextValue);
			}}
			options={displayedOptions}
			placeholder={placeholder}
			required={required}
			searchable={searchable || Boolean(values)}
			value={value}
			values={values}
			variant={variant}
		/>
	);
}
