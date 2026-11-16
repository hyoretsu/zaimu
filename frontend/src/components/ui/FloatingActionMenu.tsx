import { useRef, useState } from "react";
import { LuMenu } from "react-icons/lu";
import { Button } from "./Button";
import { ConfirmActionButton } from "./ConfirmActionButton";
import { FloatingActionButton } from "./FloatingActionButton";
import type { PageAction } from "./page-action";
import { Popover, PopoverContent, PopoverTrigger } from "./Popover";
import { ScrollArea } from "./ScrollArea";

export function FloatingActionMenu({ actions }: { actions: PageAction[] }) {
	const [open, setOpen] = useState(false);
	const actionSelected = useRef(false);
	if (!actions.length) return null;
	if (actions.length === 1) {
		const action = actions[0];
		return (
			<FloatingActionButton
				disabled={action.disabled}
				icon={action.icon}
				label={action.label}
				onClick={action.onClick}
				variant={action.variant}
			/>
		);
	}
	const trigger = <FloatingActionButton icon={LuMenu} label="Ações da tela" />;
	return (
		<Popover
			onOpenChange={nextOpen => {
				if (nextOpen) actionSelected.current = false;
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
						height: `min(${actions.length * 52 + 16}px, var(--radix-popover-content-available-height))`,
					}}
				>
					<div className="grid gap-2 p-3">
						{actions.map(item => {
							const content = (
								<>
									<item.icon aria-hidden="true" /> {item.label}
								</>
							);
							const select = () => {
								actionSelected.current = true;
								setOpen(false);
								item.onClick();
							};
							const className =
								"h-11 w-full cursor-pointer justify-start disabled:cursor-not-allowed";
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
