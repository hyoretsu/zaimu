import { useState } from "react";
import { LuFileText, LuFileUp, LuLoaderCircle, LuX } from "react-icons/lu";
import { RequiredMark } from "@/components/ui/RequiredMark";
import { cn } from "@/lib/utils";
import { usePdfFiles } from "./use-pdf-files";

const formatSize = (bytes: number) =>
	bytes < 1024 * 1024
		? `${Math.max(1, Math.round(bytes / 1024))} KB`
		: `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;

/** Drop zone for statement PDFs plus the list of picked files, in the dark glass style of the flow dialogs. */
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
	const [dragging, setDragging] = useState(false);
	return (
		<div className="grid content-start gap-2">
			<span className="text-sm leading-none font-medium" id={`${inputId}-label`}>
				{label} <RequiredMark />
			</span>
			<input
				{...inputProps}
				aria-describedby={`${inputId}-description`}
				aria-labelledby={`${inputId}-label`}
				className="peer sr-only"
				id={inputId}
				name="statement"
			/>
			<label
				aria-busy={picking}
				className={cn(
					"flex cursor-pointer flex-col items-center gap-2.5 rounded-[18px] border border-dashed px-4 py-5 text-center transition-[border-color,background] duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-[oklch(0.7_0.18_285/.6)]",
					dragging
						? "border-[oklch(0.7_0.18_285/.7)] bg-[oklch(0.55_0.21_285/.14)]"
						: "border-white/14 bg-white/3 hover:border-white/28 hover:bg-white/5",
					disabled && "cursor-not-allowed opacity-50",
				)}
				htmlFor={inputId}
				onDragLeave={() => setDragging(false)}
				onDragOver={event => {
					event.preventDefault();
					setDragging(true);
				}}
				onDrop={event => {
					event.preventDefault();
					setDragging(false);
					addFiles(Array.from(event.dataTransfer.files));
				}}
			>
				<span
					className="flex size-11 items-center justify-center rounded-[14px] border"
					style={{
						background: "oklch(0.6 0.2 285 / .18)",
						borderColor: "oklch(0.7 0.18 285 / .35)",
						color: "oklch(0.8 0.14 285)",
					}}
				>
					{picking ? (
						<LuLoaderCircle aria-hidden="true" className="size-5 animate-spin" />
					) : (
						<LuFileUp aria-hidden="true" className="size-5" />
					)}
				</span>
				<span className="flex flex-col gap-0.5">
					<span className="text-sm font-semibold text-[#f4f4f8]">
						{picking
							? "Carregando arquivos…"
							: files.length
								? "Adicionar mais arquivos"
								: "Selecionar arquivos"}
					</span>
					<span className="text-xs text-[#8b8b9e]">ou arraste os PDFs para cá</span>
				</span>
			</label>
			{files.length ? (
				<ul className="m-0 grid list-none gap-1.5 p-0">
					{files.map((file, index) => (
						<li
							className="grid min-w-0 gap-1 rounded-[14px] border border-white/8 bg-white/4 py-2 pr-2 pl-3"
							key={`${file.name}-${index}`}
						>
							<div className="flex min-w-0 items-center gap-2.5">
								<LuFileText aria-hidden="true" className="size-4 shrink-0 text-[#ff8a96]" />
								<span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#f4f4f8]">
									{file.name}
								</span>
								<span className="shrink-0 text-xs text-[#75758a] tabular-nums">
									{formatSize(file.size)}
								</span>
								<button
									aria-label={`Remover ${file.name}`}
									className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#a3a3b4] transition-colors hover:bg-white/8 hover:text-[#f4f4f8] disabled:cursor-not-allowed disabled:opacity-50"
									disabled={disabled}
									onClick={() => removeFile(index)}
									title="Remover"
									type="button"
								>
									<LuX aria-hidden="true" className="size-4" />
								</button>
							</div>
							{errors?.get(file) && (
								<p className="m-0 text-xs text-[#ff6b81]" role="alert">
									{errors.get(file)}
								</p>
							)}
						</li>
					))}
				</ul>
			) : null}
			<p className="m-0 text-xs text-[#8b8b9e]" id={`${inputId}-description`}>
				Cada PDF gera uma importação independente.
			</p>
			{error && (
				<p className="m-0 text-[13px] text-[#ff6b81]" role="alert">
					{error}
				</p>
			)}
		</div>
	);
}
