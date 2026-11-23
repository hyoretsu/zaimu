import { ActionGroup } from "@/components/ui/ActionGroup";
import { AdminPageLayout } from "../../components/AdminPageLayout";
import { CreateNetworkDialog } from "./CreateNetworkDialog";
import { NetworkCatalog } from "./NetworkCatalog";
import { NetworkReviewQueue } from "./NetworkReviewQueue";

export function NetworksPage() {
	return (
		<AdminPageLayout
			description="Consulte o catálogo global de redes cripto e revise as propostas dos usuários."
			title="Redes cripto"
		>
			<ActionGroup>
				<CreateNetworkDialog />
			</ActionGroup>
			<NetworkCatalog />
			<NetworkReviewQueue />
		</AdminPageLayout>
	);
}
