import { LuCheck } from "react-icons/lu";
import { Button } from "@/components/ui/Button";

/** Confirmation shown in place of the form once the record is saved. */
export function SavedPane({
	newLabel = "Nova transação",
	onClose,
	onNew,
	summary,
	title,
}: {
	/** Label of the button that starts another record. */
	newLabel?: string;
	onClose: () => void;
	onNew: () => void;
	summary: string;
	title: string;
}) {
	return (
		<div className="flex flex-col items-center gap-3 px-7 pt-12 pb-7 text-center">
			<span
				className="flex size-[72px] items-center justify-center rounded-full border border-[rgba(34,227,154,.4)] bg-[rgba(34,227,154,.14)] text-[#22e39a]"
				style={{ animation: "zPop .6s cubic-bezier(.34,1.56,.64,1), ntRing 1.2s .3s ease-out" }}
			>
				<LuCheck aria-hidden="true" className="size-8" strokeWidth={2.6} />
			</span>
			<h3 className="mt-2 text-xl font-extrabold" style={{ animation: "zcFade .4s .15s both" }}>
				{title}
			</h3>
			<p className="m-0 text-sm text-[#a3a3b4]" style={{ animation: "zcFade .4s .22s both" }}>
				{summary}
			</p>
			<div className="mt-3.5 flex gap-2" style={{ animation: "zcFade .4s .3s both" }}>
				<Button onClick={onClose} size="2xl" type="button" variant="outline">
					Fechar
				</Button>
				<Button onClick={onNew} size="2xl" type="button">
					{newLabel}
				</Button>
			</div>
		</div>
	);
}
