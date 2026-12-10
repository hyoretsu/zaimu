import { type ChangeEvent, useEffect, useRef, useState } from "react";

const isPdf = (file: File) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

/**
 * Picking statement PDFs: validates the type, appends to the current files and tracks the system picker, which
 * gives no signal between confirming a selection and `change` firing (large or remote files take a while).
 */
export function usePdfFiles({
	disabled = false,
	files,
	onFilesChange,
}: {
	disabled?: boolean;
	files: File[];
	onFilesChange: (files: File[]) => void;
}) {
	const [error, setError] = useState("");
	const [picking, setPicking] = useState(false);
	const pickingTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);
	const inputRef = useRef<HTMLInputElement>(null);
	useEffect(() => {
		const input = inputRef.current;
		const cancel = () => {
			clearTimeout(pickingTimeout.current);
			setPicking(false);
		};
		input?.addEventListener("cancel", cancel);
		return () => {
			input?.removeEventListener("cancel", cancel);
			clearTimeout(pickingTimeout.current);
		};
	}, []);
	const addFiles = (selected: File[]) => {
		if (disabled) return;
		if (selected.some(file => !isPdf(file))) {
			setError("Selecione apenas arquivos PDF.");
			return;
		}
		setError("");
		onFilesChange([...files, ...selected]);
	};
	return {
		addFiles,
		error,
		/** Props of the hidden file input. */
		inputProps: {
			accept: "application/pdf,.pdf",
			disabled,
			multiple: true,
			onChange: (event: ChangeEvent<HTMLInputElement>) => {
				clearTimeout(pickingTimeout.current);
				setPicking(false);
				addFiles(Array.from(event.currentTarget.files ?? []));
				event.currentTarget.value = "";
			},
			onClick: () => {
				setPicking(true);
				// Engines without the `cancel` event never report a dismissed picker.
				clearTimeout(pickingTimeout.current);
				pickingTimeout.current = setTimeout(() => setPicking(false), 60_000);
			},
			ref: inputRef,
			type: "file" as const,
		},
		picking,
		removeFile: (index: number) => onFilesChange(files.filter((_, position) => position !== index)),
	};
}
