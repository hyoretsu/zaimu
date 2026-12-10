import { LuFileUp, LuLoaderCircle } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { inputControlClassName } from "@/components/ui/input-styles";
import { Label } from "@/components/ui/Label";
import { RequiredMark } from "@/components/ui/RequiredMark";
import { usePdfFiles } from "./use-pdf-files";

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
	const { addFiles, error, inputProps, picking, removeFile } = usePdfFiles({
		disabled,
		files,
		onFilesChange,
	});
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
				{...inputProps}
				aria-describedby={`${inputId}-description`}
				aria-labelledby={`${inputId}-label`}
				className="sr-only"
				id={inputId}
				name="statement"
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
								onClick={() => removeFile(index)}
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
