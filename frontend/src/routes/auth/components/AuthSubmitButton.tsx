import { Button } from "@/components/ui/Button";
import { LoadingBars } from "./LoadingBars";

export function AuthSubmitButton({
	label,
	loading,
	loadingLabel,
}: {
	label: string;
	loading: boolean;
	loadingLabel: string;
}) {
	return (
		<Button className="zauth-button mt-1" disabled={loading} type="submit">
			{loading && <LoadingBars />}
			{loading ? loadingLabel : label}
		</Button>
	);
}
