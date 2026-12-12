import { LuCircleAlert } from "react-icons/lu";

/** Why the form was not saved, at the top of it. */
export function BudgetFormError({ message }: { message?: string }) {
	if (!message) return null;
	return (
		<p
			className="m-0 flex items-center gap-2.5 rounded-[12px] border border-[rgba(251,113,133,.35)] bg-[rgba(251,113,133,.1)] px-3 py-2.5 text-[13.5px] font-semibold text-[#fecdd3]"
			ref={node => node?.scrollIntoView({ block: "nearest" })}
			role="alert"
		>
			<LuCircleAlert aria-hidden="true" className="size-4 shrink-0" />
			{message}
		</p>
	);
}
