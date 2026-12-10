import { useState } from "react";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useSpeechDictation } from "@/hooks/use-speech-dictation";
import {
	type AiEntrySlot,
	type AiEntryValues,
	type AiPendingTarget,
	mapAiEntryDraft,
	translateAiError,
} from "@/lib/ai-entry";
import { useAiSettings, usePostAiParseEntry } from "@/lib/api";
import { getLocalDateKey } from "@/lib/date";
import { showToast, useAuthStore } from "@/stores";

const maxImageBytes = 6_000_000;

export const aiEntrySlotLabels = (slot: AiEntrySlot) =>
	slot === "account"
		? "Conta"
		: slot === "destinationAccount"
			? "Conta de destino"
			: slot === "card"
				? "Cartão"
				: "Pessoa da dívida";

function readImage(file: File) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}

/** State and actions of "Descrever com IA", shared by its form and flow appearances. */
export function useAiEntry(onApply: (values: AiEntryValues) => void) {
	const isAuthenticated = useAuthStore(state => state.isAuthenticated);
	const settings = useAiSettings({ enabled: isAuthenticated });
	const parse = usePostAiParseEntry();
	const [text, setText] = useDebouncedInput("", () => undefined);
	const [image, setImage] = useState<{ dataUrl: string; name: string } | null>(null);
	const [result, setResult] = useState<AiEntryValues | null>(null);
	const [pending, setPending] = useState<AiPendingTarget[]>([]);
	const dictation = useSpeechDictation(transcript =>
		setText(current => (current ? `${current} ${transcript}` : transcript)),
	);

	const status: "loading" | "off" | "ready" =
		isAuthenticated && settings.isPending
			? "loading"
			: !isAuthenticated || !settings.data?.available || !settings.data.enabled
				? "off"
				: "ready";
	const offReason: "disabled" | "signedOut" | "unavailable" = !isAuthenticated
		? "signedOut"
		: settings.data?.available === false
			? "unavailable"
			: "disabled";

	const submit = () => {
		const sentence = text.trim();
		if (!sentence && !image) return;
		parse.mutate(
			{
				body: {
					image: image?.dataUrl,
					text: sentence || "Recibo em anexo",
					timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
					today: getLocalDateKey(),
				},
			},
			{
				onError: error => showToast(translateAiError(error), "negative"),
				onSuccess: draft => {
					const values = mapAiEntryDraft(draft);
					setResult(values);
					setPending(values.pending);
					onApply(values);
				},
			},
		);
	};
	const attachImage = (file: File) => {
		if (file.size > maxImageBytes) {
			showToast("A imagem é grande demais. Use uma de até 6 MB.", "negative");
			return;
		}
		readImage(file).then(
			dataUrl => setImage({ dataUrl, name: file.name }),
			() => showToast("Não foi possível ler a imagem.", "negative"),
		);
	};
	const resolvePending = (slot: AiEntrySlot) =>
		setPending(current => current.filter(other => other.slot !== slot));

	return {
		attachImage,
		canSubmit: !parse.isPending && Boolean(text.trim() || image),
		dictation,
		image,
		isParsing: parse.isPending,
		offReason,
		pending,
		removeImage: () => setImage(null),
		resolvePending,
		result,
		setText,
		status,
		submit,
		text,
	};
}
