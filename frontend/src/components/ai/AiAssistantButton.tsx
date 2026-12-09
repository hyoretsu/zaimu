import { useState } from "react";
import { LuSparkles } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { useAiSettings } from "@/lib/api";
import { useAuthStore } from "@/stores";
import { AiAssistantDialog } from "./AiAssistantDialog";

/** "Perguntar" entry point. Hidden for guests and while AI assistance is unavailable or off. */
export function AiAssistantButton({ className }: { className?: string }) {
	const isAuthenticated = useAuthStore(state => state.isAuthenticated);
	const isGuestMode = useAuthStore(state => state.isGuestMode);
	const settings = useAiSettings({ enabled: isAuthenticated && !isGuestMode });
	const [open, setOpen] = useState(false);
	if (!isAuthenticated || isGuestMode || !settings.data?.available || !settings.data.enabled) return null;
	return (
		<>
			<Button
				aria-label="Perguntar à IA"
				className={className}
				onClick={() => setOpen(true)}
				size="icon"
				variant="outline"
			>
				<LuSparkles />
			</Button>
			{open && <AiAssistantDialog onOpenChange={setOpen} />}
		</>
	);
}
