import { BreathLoader } from "@/components/ui/ZaimuLoader";

/** 1a "Respiro": full-screen splash while the session starts. */
export function AppLoadingState() {
	return <BreathLoader className="min-h-dvh w-full bg-[#08080b]" />;
}
