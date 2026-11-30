import { useState } from "react";
import { LuArrowRightLeft, LuSearch } from "react-icons/lu";
import { ActionNotice } from "@/components/ui/ActionNotice";
import { Button } from "@/components/ui/Button";
import { useAccountTransfers } from "@/hooks/use-account-transfers";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import { useAuthStore } from "@/stores/auth";
import { AccountTransferList } from "./AccountTransferList";
import { AccountTransferPreview } from "./AccountTransferPreview";

export function AccountTransferBanner() {
	const userId = useAuthStore(state => state.user?.id);
	const transfers = useAccountTransfers();
	const [listOpen, setListOpen] = useState(false);
	const [selected, setSelected] = useUrlModalSelection("transfer");
	const pending =
		transfers.data?.filter(row => row.recipientId === userId && row.status === "PENDING") ?? [];
	const sent = transfers.data?.filter(row => row.senderId === userId && row.status === "PENDING") ?? [];
	return (
		<>
			{pending.length > 0 && (
				<ActionNotice
					action={
						<Button
							className="cursor-pointer"
							onClick={() =>
								pending.length === 1 ? setSelected(pending[0].id) : setListOpen(true)
							}
							variant="outline"
						>
							<LuSearch /> Revisar
						</Button>
					}
					description={`${pending.length} ${pending.length === 1 ? "convite pendente" : "convites pendentes"}`}
					icon={<LuArrowRightLeft aria-hidden="true" className="text-primary size-5" />}
					title="Convites de transferência"
					tone="primary"
				/>
			)}
			{sent.length > 0 && (
				<ActionNotice
					action={
						<Button
							className="cursor-pointer"
							onClick={() => (sent.length === 1 ? setSelected(sent[0].id) : setListOpen(true))}
							variant="outline"
						>
							<LuSearch /> Gerenciar
						</Button>
					}
					description={`${sent.length} ${sent.length === 1 ? "convite enviado aguardando resposta" : "convites enviados aguardando resposta"}`}
					icon={<LuArrowRightLeft aria-hidden="true" className="text-primary size-5" />}
					title="Convites enviados"
					tone="primary"
				/>
			)}
			{listOpen && !selected && (
				<AccountTransferList onClose={() => setListOpen(false)} onReview={setSelected} />
			)}
			{selected && <AccountTransferPreview id={selected} onClose={() => setSelected(null)} />}
		</>
	);
}
