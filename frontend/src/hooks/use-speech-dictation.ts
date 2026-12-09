import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechResultEvent {
	resultIndex: number;
	results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
}

interface Recognition {
	abort: () => void;
	continuous: boolean;
	interimResults: boolean;
	lang: string;
	onend: (() => void) | null;
	onerror: (() => void) | null;
	onresult: ((event: SpeechResultEvent) => void) | null;
	start: () => void;
	stop: () => void;
}

type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | undefined {
	if (typeof window === "undefined") return undefined;
	const scope = window as unknown as {
		SpeechRecognition?: RecognitionConstructor;
		webkitSpeechRecognition?: RecognitionConstructor;
	};
	return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

/**
 * Browser dictation through the Web Speech API. Audio never reaches the Zaimu backend; only the
 * transcribed text is handed to `onTranscript`. `supported` is false where the API is missing.
 */
export function useSpeechDictation(onTranscript: (text: string) => void, lang = "pt-BR") {
	const [listening, setListening] = useState(false);
	const recognition = useRef<Recognition | null>(null);
	const handler = useRef(onTranscript);
	handler.current = onTranscript;
	const supported = recognitionConstructor() !== undefined;

	const stop = useCallback(() => recognition.current?.stop(), []);
	const start = useCallback(() => {
		const Constructor = recognitionConstructor();
		if (!Constructor || recognition.current) return;
		const instance = new Constructor();
		instance.lang = lang;
		instance.continuous = false;
		instance.interimResults = false;
		instance.onresult = event => {
			for (let index = event.resultIndex; index < event.results.length; index++) {
				const result = event.results[index];
				if (result.isFinal) handler.current(result[0].transcript.trim());
			}
		};
		const finish = () => {
			recognition.current = null;
			setListening(false);
		};
		instance.onend = finish;
		instance.onerror = finish;
		recognition.current = instance;
		setListening(true);
		try {
			instance.start();
		} catch {
			finish();
		}
	}, [lang]);

	useEffect(() => () => recognition.current?.abort(), []);

	return { listening, start, stop, supported };
}
