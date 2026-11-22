const NO_TRACE = /^0+$/;

/** Parsed once per distinct value: `OTEL_TRACE_URL` is read per request but rarely changes. */
let cachedSource: string | undefined;
let cachedTemplate: string | undefined;

function configuredTemplate() {
	const source = process.env.OTEL_TRACE_URL?.trim();
	if (source === cachedSource) return cachedTemplate;
	cachedSource = source;
	cachedTemplate = undefined;
	if (!source) return undefined;
	try {
		const protocol = new URL(source.replaceAll("{traceId}", "0")).protocol;
		if (protocol === "http:" || protocol === "https:") cachedTemplate = source;
	} catch {
		// An invalid value disables the header instead of failing requests.
	}
	return cachedTemplate;
}

/**
 * Grafana link of one trace, or undefined without `OTEL_TRACE_URL` (or for a trace that was not
 * recorded). `OTEL_TRACE_URL` is either a template containing `{traceId}` or a Grafana base URL, in
 * which case the Explore link of the Tempo datasource (uid `tempo`) is built.
 */
export function traceUrl(traceId: string, now = Date.now()) {
	const template = configuredTemplate();
	if (!template || !/^[0-9a-f]{32}$/.test(traceId) || NO_TRACE.test(traceId)) return undefined;
	if (template.includes("{traceId}")) return template.replaceAll("{traceId}", traceId);
	const panes = JSON.stringify({
		a: {
			datasource: "tempo",
			queries: [
				{
					datasource: { type: "tempo", uid: "tempo" },
					query: traceId,
					queryType: "traceql",
					refId: "A",
				},
			],
			range: { from: String(now - 300_000), to: String(now + 3_600_000) },
		},
	});
	return `${template.replace(/\/+$/, "")}/explore?schemaVersion=1&orgId=1&panes=${encodeURIComponent(panes)}`;
}

/** Adds `x-trace-url` to a response, copying it when its headers are immutable. */
export function withTraceUrl(response: Response, url: string | undefined) {
	if (!url) return response;
	try {
		response.headers.set("x-trace-url", url);
		return response;
	} catch {
		const headers = new Headers(response.headers);
		headers.set("x-trace-url", url);
		return new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText,
		});
	}
}
