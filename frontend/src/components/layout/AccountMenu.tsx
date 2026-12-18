import { useNavigate } from "@tanstack/react-router";
import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { LuCheck, LuUserPlus } from "react-icons/lu";
import { MenuItem, MenuPanel } from "@/components/ui/MenuPanel";
import { Popover, PopoverTrigger } from "@/components/ui/Popover";
import { useAuthStore } from "@/stores";
import { userInitials } from "./user-display";

export const avatarStyle = {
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

interface AccountMenuProps {
	align?: ComponentProps<typeof MenuPanel>["align"];
	side?: ComponentProps<typeof MenuPanel>["side"];
	/** The element that opens the menu; rendered through `PopoverTrigger asChild`. */
	trigger: ReactNode;
}

/** Popover listing the accounts signed in on this device, to switch between them or add another. */
export function AccountMenu({ align = "start", side = "top", trigger }: AccountMenuProps) {
	const navigate = useNavigate();
	const { accounts, loadAccounts, switchAccount, user } = useAuthStore();
	const [open, setOpen] = useState(false);

	useEffect(() => {
		if (user?.id) void loadAccounts();
	}, [loadAccounts, user?.id]);

	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>{trigger}</PopoverTrigger>
			<MenuPanel align={align} className="w-[260px]" side={side}>
				{accounts.map(account => {
					const active = account.user.id === user?.id;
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
