import type { ReactNode } from "react";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { useMediaQuery } from "@/hooks/use-media-query";

export function BankSyncLayout({ children }: { children: ReactNode }) {
	const isMobile = useMediaQuery("(max-width: 1023px)");
	const content = (
		<PageContainer className="space-y-6">
			<PageHeader
				backTo="/settings"
				description="Conecte seus bancos e importe seu histórico automaticamente."
				title="Sincronização bancária"
			/>
			{children}
		</PageContainer>
	);
	return isMobile ? content : <ScrollArea className="h-dvh min-h-0">{content}</ScrollArea>;
}
