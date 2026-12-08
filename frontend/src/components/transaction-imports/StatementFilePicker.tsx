import { useEffect, useRef, useState } from "react";
import { LuFileUp, LuLoaderCircle } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { inputControlClassName } from "@/components/ui/input-styles";
import { Label } from "@/components/ui/Label";
import { RequiredMark } from "@/components/ui/RequiredMark";

export function StatementFilePicker({
	files,
	inputId = "transaction-import-file",
	label = "Extrato em PDF",
	onFilesChange,
	disabled = false,
	errors,
}: {
	/** Why each file failed its last import, shown under the file. */
	errors?: ReadonlyMap<File, string>;
	files: File[];
	inputId?: string;
	label?: string;
	onFilesChange: (files: File[]) => void;
	disabled?: boolean;
}) {
	const [error, setError] = useState("");
	// The system picker gives no signal between confirming a selection and `change` firing (large or remote files take a while), so waiting starts when it opens.
	const [picking, setPicking] = useState(false);
	const pickingTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);
	const inputRef = useRef<HTMLInputElement>(null);
	const stopPicking = () => {
		clearTimeout(pickingTimeout.current);
		setPicking(false);
	};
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
		if (
			selected.some(
				file => file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf"),
			)
		) {
			setError("Selecione apenas arquivos PDF.");
			return;
		}
		setError("");
		onFilesChange([...files, ...selected]);
	};
	return (
		<div
			className="focus-within:ring-ring grid content-start gap-2 focus-within:ring-2"
			onDragOver={event => event.preventDefault()}
			onDrop={event => {
				event.preventDefault();
				addFiles(Array.from(event.dataTransfer.files));
			}}
		>
			<Label asChild id={`${inputId}-label`}>
				<span>
					{label} <RequiredMark />
				</span>
			</Label>
			<input
				accept="application/pdf,.pdf"
				aria-describedby={`${inputId}-description`}
				aria-labelledby={`${inputId}-label`}
				className="sr-only"
				disabled={disabled}
				id={inputId}
				multiple
				name="statement"
				onChange={event => {
					stopPicking();
					addFiles(Array.from(event.currentTarget.files ?? []));
					event.currentTarget.value = "";
				}}
				onClick={() => {
					setPicking(true);
					// Engines without the `cancel` event never report a dismissed picker.
					clearTimeout(pickingTimeout.current);
					pickingTimeout.current = setTimeout(() => setPicking(false), 60_000);
				}}
				ref={inputRef}
				type="file"
			/>
			<Label
				aria-busy={picking}
				className={`${inputControlClassName} hover:bg-input/50 cursor-pointer gap-2`}
				htmlFor={inputId}
			>
				{picking ? (
					<LuLoaderCircle className="shrink-0 animate-spin" />
				) : (
					<LuFileUp className="shrink-0" />
				)}
				<span>{picking ? "Carregando arquivos…" : "Selecionar arquivos"}</span>
			</Label>
			<ul className="grid gap-1">
				{files.map((file, index) => (
					<li className="grid min-w-0 gap-1" key={`${file.name}-${index}`}>
						<div className="flex min-w-0 items-center gap-2">
							<span className="min-w-0 flex-1 truncate">{file.name}</span>
							<Button
								aria-label={`Remover ${file.name}`}
								disabled={disabled}
								onClick={() =>
									onFilesChange(files.filter((_, position) => position !== index))
								}
								type="button"
								variant="ghost"
							>
								Remover
							</Button>
						</div>
						{errors?.get(file) && (
							<p className="text-destructive text-xs" role="alert">
								{errors.get(file)}
							</p>
						)}
					</li>
				))}
			</ul>
			<p className="text-muted-foreground text-xs" id={`${inputId}-description`}>
				Cada PDF gera uma importação independente.
			</p>
			{error && (
				<p className="text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
		</div>
	);
}
