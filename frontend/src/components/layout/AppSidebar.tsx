import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { LuLogOut, LuPanelLeftClose } from "react-icons/lu";
import { AiAssistantButton } from "@/components/ai/AiAssistantButton";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { toast } from "@/lib/toast";
import { useAuthStore, useSidebarStore } from "@/stores";
import { HoverIcon } from "./HoverIcon";
import { primaryNavigation, settingsNavigation } from "./navigation";
import { userInitials } from "./user-display";

const active = (pathname: string, to: string) => (to === "/" ? pathname === "/" : pathname.startsWith(to));
const ease = "cubic-bezier(.22,1,.36,1)";

const squareButton = {
	alignItems: "center",
	background: "transparent",
	border: "1px solid rgba(255,255,255,.08)",
	borderRadius: 10,
	color: "#c4c4d2",
	cursor: "pointer",
	display: "flex",
	flexShrink: 0,
	height: 32,
	justifyContent: "center",
	padding: 0,
	width: 32,
} as const;

export function AppSidebar() {
	const pathname = useLocation().pathname;
	const navigate = useNavigate();
	const { isGuestMode, logout, user } = useAuthStore();
	const { collapsed, toggleCollapsed } = useSidebarStore();
	const collapseLabel = collapsed ? "Expandir menu" : "Recolher menu";

	const signOut = async () => {
		await logout();
		toast.info("Sessão encerrada.");
		await navigate({ to: "/auth" });
	};

	const fade = (max: number) =>
		({
			maxWidth: collapsed ? 0 : max,
			opacity: collapsed ? 0 : 1,
			overflow: "hidden",
			transition: `max-width .45s ${ease}, opacity .3s`,
			whiteSpace: "nowrap",
		}) as const;

	return (
		<aside
			style={{
				backdropFilter: "blur(24px)",
				background: "rgba(10,10,14,.55)",
				borderRight: "1px solid rgba(255,255,255,.07)",
				boxSizing: "border-box",
				display: "flex",
				flexDirection: "column",
				gap: 28,
				height: "100%",
				overflow: "hidden",
				padding: "24px 16px 16px",
				position: "relative",
				WebkitBackdropFilter: "blur(24px)",
				zIndex: 2,
			}}
		>
			<div style={{ display: "flex", flexDirection: "column", gap: 28, height: "100%" }}>
				<div
					style={{
						alignItems: "center",
						display: "flex",
						gap: collapsed ? 0 : 12,
						justifyContent: collapsed ? "center" : "flex-start",
						padding: "4px 8px",
						transition: "gap .4s",
					}}
				>
					<img
						alt=""
						src="/zaimu-icon.svg"
						style={{ borderRadius: 11, flexShrink: 0, height: 38, width: 38 }}
					/>
					<div style={{ display: "flex", flexDirection: "column", gap: 2, ...fade(180) }}>
						<img
							alt="Zaimu"
							src="/brand/zaimu-wordmark.svg"
							style={{
								alignSelf: "flex-start",
								filter: "invert(1)",
								height: 17,
								width: "auto",
							}}
						/>
						<span style={{ color: "#8b8b9e", fontSize: 11, whiteSpace: "nowrap" }}>
							Seu dinheiro, sem ruído.
						</span>
					</div>
				</div>
				<button
					aria-label={collapseLabel}
					className="z-shell-btn"
					onClick={toggleCollapsed}
					style={{
						alignItems: "center",
						alignSelf: collapsed ? "center" : "flex-end",
						background: "rgba(255,255,255,.04)",
						border: "1px solid rgba(255,255,255,.08)",
						borderRadius: 10,
						color: "#a3a3b4",
						cursor: "pointer",
						display: "flex",
						height: 32,
						justifyContent: "center",
						marginTop: -16,
						padding: 0,
						transition: "background .2s, color .2s",
						width: 32,
					}}
					title={collapseLabel}
					type="button"
				>
					<HoverIcon kind="slide">
						<LuPanelLeftClose
							size={16}
							style={{
								transform: collapsed ? "scaleX(-1)" : "none",
								transition: "transform .4s",
							}}
						/>
					</HoverIcon>
				</button>
				<nav
					aria-label="Navegação principal"
					style={{ display: "flex", flexDirection: "column", gap: 4 }}
				>
					{primaryNavigation.map(item => {
						const on = active(pathname, item.to);
						return (
							<Link
								aria-current={on ? "page" : undefined}
								aria-label={item.label}
								key={item.to}
								style={{
									alignItems: "center",
									background: on ? "rgba(255,255,255,.07)" : "transparent",
									border: `1px solid ${on ? "rgba(255,255,255,.08)" : "transparent"}`,
									borderRadius: 14,
									boxSizing: "border-box",
									color: on ? "oklch(0.76 0.17 285)" : "#a3a3b4",
									display: "flex",
									font: "inherit",
									fontSize: 14,
									fontWeight: on ? 700 : 500,
									gap: collapsed ? 0 : 12,
									height: 44,
									overflow: "hidden",
									padding: collapsed ? "0 0 0 15px" : "0 14px",
									textAlign: "left",
									textDecoration: "none",
									transition: "all .25s",
									whiteSpace: "nowrap",
								}}
								title={item.label}
								to={item.to}
							>
								<HoverIcon kind={item.motion}>
									<item.icon size={19} />
								</HoverIcon>
								<span style={{ ...fade(160), maxWidth: collapsed ? 0 : 160 }}>
									{item.label}
								</span>
							</Link>
						);
					})}
				</nav>
				<div
					style={{
						alignItems: "center",
						background: "rgba(255,255,255,.04)",
						border: "1px solid rgba(255,255,255,.08)",
						borderRadius: 18,
						display: "flex",
						flexDirection: collapsed ? "column" : "row",
						gap: 8,
						marginTop: "auto",
						padding: 10,
					}}
				>
					<div
						style={{
							alignItems: "center",
							background: "oklch(0.55 0.21 285)",
							borderRadius: 12,
							color: "#fff",
							display: "flex",
							flexShrink: 0,
							fontSize: 13,
							fontWeight: 700,
							height: 36,
							justifyContent: "center",
							width: 36,
						}}
					>
						{isGuestMode ? "CV" : userInitials(user?.name)}
					</div>
					<div style={{ display: collapsed ? "none" : "block", flex: 1, minWidth: 0 }}>
						<p
							style={{
								color: "#f4f4f8",
								fontSize: 13,
								fontWeight: 600,
								margin: 0,
								overflow: "hidden",
								textOverflow: "ellipsis",
								whiteSpace: "nowrap",
							}}
						>
							{isGuestMode ? "Modo convidado" : user?.name}
						</p>
						<p
							style={{
								color: "#8b8b9e",
								fontSize: 11,
								margin: 0,
								overflow: "hidden",
								textOverflow: "ellipsis",
								whiteSpace: "nowrap",
							}}
						>
							{isGuestMode ? "Dados salvos neste dispositivo" : user?.email}
						</p>
					</div>
					<AiAssistantButton className="z-shell-icon size-8 shrink-0 rounded-[10px] border-white/[.08] bg-transparent p-0 text-[#c4c4d2] hover:bg-white/[.06] hover:text-[#c4c4d2]" />
					<NotificationCenter className="z-shell-icon size-8 shrink-0 rounded-[10px] border-white/[.08] bg-transparent p-0 text-[#c4c4d2] hover:bg-white/[.06] hover:text-[#c4c4d2]" />
					<Link
						aria-label={settingsNavigation.label}
						className="z-shell-icon"
						style={squareButton}
						title={settingsNavigation.label}
						to={settingsNavigation.to}
					>
						<HoverIcon kind="spin">
							<settingsNavigation.icon size={15} />
						</HoverIcon>
					</Link>
					{!isGuestMode && (
						<button
							aria-label="Sair"
							className="z-shell-icon"
							onClick={signOut}
							style={{
								...squareButton,
								background: "rgba(255,138,150,.08)",
								border: "1px solid rgba(255,138,150,.22)",
								color: "#ff9aa6",
							}}
							type="button"
						>
							<HoverIcon kind="slide">
								<LuLogOut size={15} />
							</HoverIcon>
						</button>
					)}
				</div>
			</div>
		</aside>
	);
}
