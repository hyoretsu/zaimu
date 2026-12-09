import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { LuArrowUpRight, LuSend } from "react-icons/lu";
import { AiSuggestionBadge } from "@/components/ui/AiSuggestionBadge";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { aiErrorMessage } from "@/lib/ai-errors";
import { type AiAssistantMessage, useAskAiAssistant } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Citation {
	route: string;
	tool: string;
}
interface Turn extends AiAssistantMessage {
	citations?: Citation[];
	error?: boolean;
}

const maxMessages = 20;
const maxLength = 2000;
export function AiAssistantDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
	const navigate = useNavigate();
	const ask = useAskAiAssistant();
	const [turns, setTurns] = useState<Turn[]>([]);
	const [draft, setDraft] = useState("");
	const endRef = useRef<HTMLDivElement>(null);
	// Failed turns stay visible but are not sent back as conversation context.
	const history = turns.filter(turn => !turn.error);
	const full = history.length >= maxMessages - 1;
	const trimmed = draft.trim();

	useEffect(() => {
		endRef.current?.scrollIntoView?.({ block: "nearest" });
	}, [turns, ask.isPending]);

	const send = () => {
		if (!trimmed || ask.isPending || full) return;
		const messages: AiAssistantMessage[] = [
			...history.map(({ content, role }) => ({ content, role })),
			{ content: trimmed, role: "user" },
		];
		setTurns(current => [...current, { content: trimmed, role: "user" }]);
		setDraft("");
		ask.mutate(messages, {
			onError: error =>
				setTurns(current => [
					...current,
					{ content: aiErrorMessage(error), error: true, role: "assistant" },
				]),
			onSuccess: data =>
				setTurns(current => [
					...current,
					{ citations: data.citations, content: data.text, role: "assistant" },
				]),
		});
	};

	const open = (citation: Citation) => {
		onOpenChange(false);
		const url = new URL(citation.route, "http://localhost");
		void navigate({
			search: Object.fromEntries(url.searchParams) as never,
			to: url.pathname as never,
		});
	};

	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent className="sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Perguntar</DialogTitle>
					<DialogDescription>
						Pergunte sobre seus dados financeiros. As respostas usam apenas leituras das suas
						informações e podem conter erros: confira nas telas citadas.
					</DialogDescription>
				</DialogHeader>
				<form
					className="flex min-h-0 min-w-0 flex-1 flex-col gap-5"
					onSubmit={event => {
						event.preventDefault();
						send();
					}}
				>
					<DialogBody>
						<div aria-live="polite" className="grid gap-3">
							{!turns.length && (
								<p className="text-muted-foreground text-sm">
									Ex: Quanto gastei com mercado no mês passado?
								</p>
							)}
							{turns.map((turn, index) => (
								<div
									className={cn(
										"grid max-w-[90%] gap-2 rounded-2xl border px-3 py-2 text-sm",
										turn.role === "user"
											? "bg-primary/10 border-primary/15 justify-self-end"
											: turn.error
												? "border-destructive/30 text-destructive"
												: "bg-muted/45 border-border",
									)}
									key={`${index}:${turn.role}`}
								>
									{turn.role === "assistant" && !turn.error && (
										<AiSuggestionBadge label="resposta" />
									)}
									<p className="break-words whitespace-pre-wrap">{turn.content}</p>
									{!!turn.citations?.length && (
										<ul className="flex flex-wrap gap-2">
											{turn.citations.map(citation => (
												<li key={citation.route}>
													<Button
														className="cursor-pointer"
														onClick={() => open(citation)}
														size="sm"
														type="button"
														variant="outline"
													>
														<LuArrowUpRight /> Ver na tela
													</Button>
												</li>
											))}
										</ul>
									)}
								</div>
							))}
							{ask.isPending && <Skeleton className="h-14 w-3/4 rounded-2xl" />}
							<div ref={endRef} />
						</div>
					</DialogBody>
					<DialogFooter className="items-end">
						<textarea
							aria-label="Sua pergunta"
							className="border-input bg-background placeholder:text-muted-foreground focus-visible:ring-ring min-h-10 flex-1 resize-none rounded-xl border px-3 py-2 text-sm outline-none focus-visible:ring-2"
							disabled={full}
							maxLength={maxLength}
							onChange={event => setDraft(event.currentTarget.value)}
							placeholder={
								full
									? "Limite da conversa atingido. Feche e abra para recomeçar."
									: "Ex: Quanto gastei em março?"
							}
							rows={2}
							value={draft}
						/>
						<Button
							className="cursor-pointer disabled:cursor-not-allowed"
							disabled={!trimmed || ask.isPending || full}
							type="submit"
						>
							<LuSend /> Enviar
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
