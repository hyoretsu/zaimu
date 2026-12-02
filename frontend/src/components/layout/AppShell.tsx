import type { ReactNode } from "react";
import { PushNotificationLifecycle } from "@/components/notifications/PushNotificationLifecycle";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useSidebarStore } from "@/stores";
import { AppSidebar } from "./AppSidebar";
import { MobileAppShell } from "./MobileAppShell";
import { ShellBackdrop, shellFont } from "./ShellBackdrop";

export function AppShell({ children }: { children: ReactNode }) {
	const isMobile = useMediaQuery("(max-width: 1023px)");
	const collapsed = useSidebarStore(state => state.collapsed);
	if (isMobile)
		return (
			<>
				<PushNotificationLifecycle />
				<MobileAppShell />
			</>
		);

	return (
		<div
			className="dark relative grid h-dvh overflow-hidden"
			style={{
				background: "#050507",
				color: "#f4f4f8",
				fontFamily: shellFont,
				gridTemplateColumns: `${collapsed ? "84px" : "256px"} minmax(0,1fr)`,
				transition: "grid-template-columns .5s cubic-bezier(.22,1,.36,1)",
			}}
		>
			<PushNotificationLifecycle />
			<ShellBackdrop />
			<AppSidebar />
			<main
				className="relative z-[1] h-full min-w-0 overflow-x-hidden overflow-y-auto"
				style={{
					scrollbarColor: "rgba(255,255,255,.18) transparent",
					scrollbarGutter: "stable",
					scrollbarWidth: "thin",
				}}
			>
				{children}
			</main>
		</div>
	);
}
