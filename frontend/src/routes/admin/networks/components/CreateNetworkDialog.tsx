import { LuPlus } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { NetworkFormDialog } from "./NetworkFormDialog";

export function CreateNetworkDialog() {
	return (
		<NetworkFormDialog
			trigger={
				<Button>
					<LuPlus />
					Criar rede
				</Button>
			}
		/>
	);
}
