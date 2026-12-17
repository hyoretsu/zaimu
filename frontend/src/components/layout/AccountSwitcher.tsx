import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LuCheck, LuChevronsUpDown, LuUserPlus } from "react-icons/lu";
import { MenuItem, MenuPanel } from "@/components/ui/MenuPanel";
import { Popover, PopoverTrigger } from "@/components/ui/Popover";
import { useAuthStore } from "@/stores";
import { userInitials } from "./user-display";

const avatarStyle = {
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
} as const;

const ellipsis = {
	margin: 0,
	overflow: "hidden",
	textOverflow: "ellipsis",
	whiteSpace: "nowrap",
} as const;

/** Active account card; for signed-in users it opens the list of accounts of this device. */
export function AccountSwitcher({ collapsed }: { collapsed: boolean }) {
	const navigate = useNavigate();
	const { accounts, isGuestMode, loadAccounts, switchAccount, user } = useAuthStore();
	const [open, setOpen] = useState(false);

	useEffect(() => {
		if (user?.id) void loadAccounts();
	}, [loadAccounts, user?.id]);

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
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>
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
			</PopoverTrigger>
			<MenuPanel align="start" className="w-[260px]" side="top">
				{accounts.map(account => {
					const active = account.user.id === user.id;
					return (
						<MenuItem
							className="h-auto py-2"
							key={account.user.id}
							onClick={async () => {
								setOpen(false);
								await switchAccount(account.token);
							}}
						>
							<span
								style={{
									...avatarStyle,
									borderRadius: 9,
									fontSize: 11,
									height: 28,
									width: 28,
								}}
							>
								{userInitials(account.user.name)}
							</span>
							<span className="flex min-w-0 flex-1 flex-col">
								<span className="truncate text-[13px] font-semibold">
									{account.user.name}
								</span>
								<span className="truncate text-[11px] text-[#8b8b9e]">
									{account.user.email}
								</span>
							</span>
							{active && <LuCheck className="shrink-0" size={15} />}
						</MenuItem>
					);
				})}
				<MenuItem
					onClick={() => {
						setOpen(false);
						void navigate({ to: "/auth" });
					}}
				>
					<LuUserPlus size={15} />
					Adicionar conta
				</MenuItem>
			</MenuPanel>
		</Popover>
	);
}
