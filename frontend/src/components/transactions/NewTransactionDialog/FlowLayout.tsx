import { type ReactNode, useState } from "react";
import { DialogBody } from "@/components/ui/Dialog";
import { FlowFooter } from "./FlowFooter";
import { type FlowStep, FlowStepper } from "./FlowStepper";

/** Current step plus a counter that replays the slide animation on every change. */
export function useFlowSteps() {
	const [state, setState] = useState({ count: 0, direction: "Next" as "Next" | "Prev", step: 1 });
	const go = (step: number) =>
		setState(current =>
			step === current.step
				? current
				: { count: current.count + 1, direction: step > current.step ? "Next" : "Prev", step },
		);
	return { ...state, go };
}

const NEXT_LABELS = ["Mais detalhes", "Extras"];

/**
 * Body of a multi-step flow: step indicator, scrollable pane and footer, inside one form so Enter shortcuts and
 * the save button submit it.
 */
export function FlowLayout({
	canSave,
	children,
	flow,
	hint,
	nextLabels = NEXT_LABELS,
	onDiscard,
	onSubmit,
	pending,
	saveLabel,
	steps,
}: {
	canSave: boolean;
	children: ReactNode;
	flow: ReturnType<typeof useFlowSteps>;
	hint: string;
	/** Label of the "next" button on each step but the last. */
	nextLabels?: string[];
	onDiscard: () => void;
	onSubmit: () => void;
	pending: boolean;
	saveLabel: string;
	steps: FlowStep[];
}) {
	const animation = flow.count
		? `zc${flow.direction}${flow.count % 2 ? "A" : "B"} .38s cubic-bezier(.22,.8,.3,1)`
		: undefined;
	return (
		<form
			className="flex min-h-0 min-w-0 flex-1 flex-col"
			noValidate
			onSubmit={event => {
				event.preventDefault();
				onSubmit();
			}}
		>
			<div className="shrink-0 px-[22px] pt-5">
				<FlowStepper current={flow.step} onStepChange={flow.go} steps={steps} />
			</div>
			<DialogBody className="m-0 min-h-[200px] flex-1 [&>[data-slot=scroll-area-viewport]>div>div]:gap-0">
				<div className="flex flex-col gap-5 px-[22px] py-5" key={flow.step} style={{ animation }}>
					{children}
				</div>
			</DialogBody>
			<FlowFooter
				canSave={canSave}
				hint={hint}
				nextLabel={nextLabels[flow.step - 1]}
				onBack={flow.step > 1 ? () => flow.go(flow.step - 1) : undefined}
				onDiscard={onDiscard}
				onNext={flow.step < steps.length ? () => flow.go(flow.step + 1) : undefined}
				pending={pending}
				saveLabel={saveLabel}
			/>
		</form>
	);
}

/** Footer hint: what still blocks saving, or that the optional steps remain. */
export function flowHint(missing: string[], step: number, lastStep: number) {
	if (!missing.length)
		return step === lastStep
			? "Tudo pronto para salvar."
			: "Obrigatórios completos. As próximas etapas são opcionais.";
	const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} e ${missing.at(-1)}` : missing[0];
	return `Falta preencher: ${list}`;
}
