import { LuArrowUpDown } from "react-icons/lu";
import { Button } from "@/components/ui/Button";

interface SwapAccountsButtonProps {
	disabled?: boolean;
	onSwap: () => void;
}

export function SwapAccountsButton({ disabled, onSwap }: SwapAccountsButtonProps) {
	return (
		<div className="flex justify-center">
			<Button
				aria-label="Inverter origem e destino"
				className="cursor-pointer disabled:cursor-not-allowed"
				disabled={disabled}
				onClick={onSwap}
				size="icon-sm"
				type="button"
				variant="outline"
			>
				<LuArrowUpDown />
			</Button>
		</div>
	);
}
