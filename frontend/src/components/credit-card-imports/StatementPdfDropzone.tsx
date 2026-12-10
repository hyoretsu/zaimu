import { useState } from "react";
import { LuLoaderCircle, LuUpload, LuX } from "react-icons/lu";
import { usePdfFiles } from "@/components/transaction-imports";
import { FieldLabel } from "@/components/transactions/NewTransactionDialog/FieldLabel";

const sizeLabel = (bytes: number) =>
	bytes >= 1024 * 1024
		? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`
		: `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Drop area for statement PDFs and the list of files chosen, each removable. */
export function StatementPdfDropzone({
	files,
	inputId,
	onFilesChange,
}: {
	files: File[];
	inputId: string;
	onFilesChange: (files: File[]) => void;
}) {
	const { addFiles, error, inputProps, picking, removeFile } = usePdfFiles({ files, onFilesChange });
	const [dragging, setDragging] = useState(false);
	const active = dragging || picking;
	return (
		<div className="flex min-w-0 flex-col gap-2">
			<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
				<FieldLabel htmlFor={inputId} id={`${inputId}-label`} required>
					Fatura em PDF
				</FieldLabel>
				<p className="m-0 text-xs text-[#75758a]" id={`${inputId}-description`}>
					Cada PDF gera uma importação independente.
				</p>
			</div>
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
				className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border-[1.5px] border-dashed text-center transition-[background,border-color] duration-250 peer-focus-visible:ring-2 peer-focus-visible:ring-[oklch(0.7_0.18_285/.6)] hover:border-[oklch(0.75_0.18_285/.8)] hover:bg-[oklch(0.55_0.21_285/.12)]"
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
				style={{
					background: active ? "oklch(0.55 0.21 285 / .14)" : "oklch(0.55 0.21 285 / .06)",
					borderColor: active ? "oklch(0.75 0.18 285 / .8)" : "oklch(0.7 0.18 285 / .45)",
					padding: files.length ? "14px" : "22px 14px",
				}}
			>
				<span className="flex size-9 items-center justify-center rounded-full bg-[oklch(0.55_0.21_285/.22)] text-white">
					{picking ? (
						<LuLoaderCircle aria-hidden="true" className="size-[17px] animate-spin" />
					) : (
						<LuUpload aria-hidden="true" className="size-[17px]" />
					)}
				</span>
				<span className="text-sm font-bold text-[#f4f4f8]">
					{picking
						? "Carregando arquivos…"
						: files.length
							? "Adicionar mais PDFs"
							: "Selecionar faturas em PDF"}
				</span>
				<span className="text-xs text-[#8b8b9e]">
					Arraste aqui ou toque para selecionar · somente PDF
				</span>
			</label>
			{files.length ? (
				<ul className="m-0 flex list-none flex-col gap-1.5 p-0">
					{files.map((file, index) => (
						<li
							className="flex min-w-0 items-center gap-2.5 rounded-[13px] border border-white/8 bg-white/4 py-2 pr-2 pl-2.5"
							key={`${file.name}-${file.lastModified}-${index}`}
						>
							<span
								aria-hidden="true"
								className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-[rgba(255,138,150,.14)] text-[9px] font-extrabold text-[#ff8a96]"
							>
								PDF
							</span>
							<span className="flex min-w-0 flex-1 flex-col gap-px">
								<span className="truncate text-[13px] font-semibold text-[#f4f4f8]">
									{file.name}
								</span>
								<span className="text-[11px] text-[#8b8b9e]">{sizeLabel(file.size)}</span>
							</span>
							<button
								aria-label={`Remover ${file.name}`}
								className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-[#8b8b9e] transition-colors hover:bg-white/8 hover:text-white"
								onClick={() => removeFile(index)}
								type="button"
							>
								<LuX aria-hidden="true" className="size-[15px]" />
							</button>
						</li>
					))}
				</ul>
			) : null}
			{error ? (
				<p className="m-0 text-xs font-semibold text-[#ff6b81]" role="alert">
					{error}
				</p>
			) : null}
		</div>
	);
}
