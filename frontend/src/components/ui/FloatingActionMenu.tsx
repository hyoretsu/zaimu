import { useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight, LuMenu } from "react-icons/lu";
import { Button } from "./Button";
import { ConfirmActionButton } from "./ConfirmActionButton";
import { FloatingActionButton } from "./FloatingActionButton";
import type { PageAction } from "./page-action";
import { Popover, PopoverContent, PopoverTrigger } from "./Popover";
import { ScrollArea } from "./ScrollArea";

export function FloatingActionMenu({ actions: rootActions }: { actions: PageAction[] }) {
	const [open, setOpen] = useState(false);
	const [groupLabel, setGroupLabel] = useState<string | null>(null);
	const actionSelected = useRef(false);
	const single = rootActions.length === 1 ? rootActions[0] : undefined;
	const actions = single?.submenu ?? rootActions;
	const group = groupLabel ? rootActions.find(item => item.label === groupLabel) : undefined;
	const visible = group?.submenu ?? actions;
	if (!actions.length) return null;
	if (actions.length === 1 && actions[0].onClick) {
		const action = actions[0];
		return (
			<FloatingActionButton
				disabled={action.disabled}
				icon={action.icon}
				label={action.label}
				onClick={action.onClick!}
				variant={action.variant}
			/>
		);
	}
	const trigger = <FloatingActionButton icon={LuMenu} label="Ações da tela" />;
	return (
		<Popover
			onOpenChange={nextOpen => {
				if (nextOpen) actionSelected.current = false;
				setGroupLabel(null);
				setOpen(nextOpen);
			}}
			open={open}
		>
			<PopoverTrigger asChild>{trigger}</PopoverTrigger>
			<PopoverContent
				align="end"
				aria-label="Ações da tela"
				className="p-0"
				onCloseAutoFocus={event => {
					// An action may open a dialog. Keep its focus instead of returning to the menu trigger.
					if (actionSelected.current) event.preventDefault();
				}}
				side="top"
				sideOffset={12}
			>
				<ScrollArea
					className="min-h-0 overflow-hidden rounded-2xl"
					style={{
						height: `min(${(visible.length + (group ? 1 : 0)) * 52 + 16}px, var(--radix-popover-content-available-height))`,
					}}
				>
					<div className="grid gap-2 p-3">
						{group && (
							<Button
								className="h-11 w-full cursor-pointer justify-start"
								onClick={() => setGroupLabel(null)}
								type="button"
								variant="outline"
							>
								<LuChevronLeft aria-hidden="true" /> {group.label}
							</Button>
						)}
						{visible.map(item => {
							const content = (
								<>
									<item.icon aria-hidden="true" /> {item.label}
								</>
							);
							const select = () => {
								actionSelected.current = true;
								setOpen(false);
								item.onClick?.();
							};
							const className =
								"h-11 w-full cursor-pointer justify-start disabled:cursor-not-allowed";
							if (item.submenu) {
								return (
									<Button
										className={className}
										key={item.label}
										onClick={() => setGroupLabel(item.label)}
										type="button"
										variant="outline"
									>
										{content}
										<LuChevronRight aria-hidden="true" className="ml-auto" />
									</Button>
								);
							}
							return item.confirmation ? (
								<ConfirmActionButton
									className={className}
									confirmation={item.confirmation}
									disabled={item.disabled}
									key={item.label}
									onConfirm={select}
									type="button"
									variant={item.variant ?? "destructive"}
								>
									{content}
								</ConfirmActionButton>
							) : (
								<Button
									className={className}
									disabled={item.disabled}
									key={item.label}
									onClick={select}
									type="button"
									variant="outline"
								>
									{content}
								</Button>
							);
						})}
					</div>
				</ScrollArea>
			</PopoverContent>
		</Popover>
	);
}
