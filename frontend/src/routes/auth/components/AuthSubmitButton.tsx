import { Button } from "@/components/ui/Button";
import { CatSpinner } from "@/components/ui/ZaimuLoader";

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
			{loading && <CatSpinner size={20} />}
			{loading ? loadingLabel : label}
		</Button>
	);
}
