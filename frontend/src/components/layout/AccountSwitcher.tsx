import { LuChevronsUpDown } from "react-icons/lu";
import { useAuthStore } from "@/stores";
import { AccountMenu, avatarStyle } from "./AccountMenu";
import { userInitials } from "./user-display";

const ellipsis = {
	margin: 0,
	overflow: "hidden",
	textOverflow: "ellipsis",
	whiteSpace: "nowrap",
} as const;

/** Active account card; for signed-in users it opens the list of accounts of this device. */
export function AccountSwitcher({ collapsed }: { collapsed: boolean }) {
	const { isGuestMode, user } = useAuthStore();

	const identity = (
		<>
			<div style={avatarStyle}>{isGuestMode ? "CV" : userInitials(user?.name)}</div>
			<div style={{ display: collapsed ? "none" : "block", flex: 1, minWidth: 0, textAlign: "left" }}>
				<p style={{ ...ellipsis, color: "#f4f4f8", fontSize: 13, fontWeight: 600 }}>
					{isGuestMode ? "Modo convidado" : user?.name}
				</p>
				<p style={{ ...ellipsis, color: "#8b8b9e", fontSize: 11 }}>
					{isGuestMode ? "Dados salvos neste dispositivo" : user?.email}
				</p>
			</div>
		</>
	);

	if (isGuestMode || !user)
		return <div style={{ alignItems: "center", display: "flex", gap: 8, minWidth: 0 }}>{identity}</div>;

	return (
		<AccountMenu
			trigger={
				<button
					aria-label="Trocar de conta"
					className="z-shell-icon"
					style={{
						alignItems: "center",
						background: "transparent",
						border: 0,
						borderRadius: 12,
						color: "#c4c4d2",
						cursor: "pointer",
						display: "flex",
						gap: 8,
						minWidth: 0,
						padding: 0,
						width: "100%",
					}}
					type="button"
				>
					{identity}
					{!collapsed && <LuChevronsUpDown size={14} style={{ flexShrink: 0 }} />}
				</button>
			}
		/>
	);
}
