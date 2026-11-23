import { afterEach, expect, test } from "bun:test";
import { context, propagation, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { instrumentRequest } from "./http";
import { traceUrl } from "./trace-url";

const provider = new TracerProvider({
	spanProcessors: [new SimpleSpanProcessor({ exporter: new InMemorySpanExporter() })],
});
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
trace.setGlobalTracerProvider(provider);
propagation.setGlobalPropagator(new W3CTraceContextPropagator());
process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://127.0.0.1:1";

const TRACE = "0123456789abcdef0123456789abcdef";
afterEach(() => {
	delete process.env.OTEL_TRACE_URL;
});

test("no header without OTEL_TRACE_URL", async () => {
	const response = await instrumentRequest(async () => new Response("ok"))(new Request("http://x/a"));
	expect(response.headers.has("x-trace-url")).toBe(false);
	expect(traceUrl(TRACE)).toBeUndefined();
});

test("a template receives the trace id", () => {
	process.env.OTEL_TRACE_URL = "https://grafana.example.com/trace/{traceId}?orgId=1";
	expect(traceUrl(TRACE)).toBe(`https://grafana.example.com/trace/${TRACE}?orgId=1`);
});

test("a base URL becomes the Tempo Explore link with an absolute range", () => {
	process.env.OTEL_TRACE_URL = "https://grafana.example.com/";
	const url = new URL(traceUrl(TRACE, 1_700_000_000_000) as string);
	expect(url.origin + url.pathname).toBe("https://grafana.example.com/explore");
	const panes = JSON.parse(url.searchParams.get("panes") as string);
	expect(panes.a.datasource).toBe("tempo");
	expect(panes.a.queries[0]).toMatchObject({ query: TRACE, queryType: "traceql" });
	expect(panes.a.range).toEqual({ from: "1699999700000", to: "1700003600000" });
});

test("invalid URLs and unrecorded traces yield no link", () => {
	process.env.OTEL_TRACE_URL = "javascript:alert({traceId})";
	expect(traceUrl(TRACE)).toBeUndefined();
	process.env.OTEL_TRACE_URL = "not a url";
	expect(traceUrl(TRACE)).toBeUndefined();
	process.env.OTEL_TRACE_URL = "https://grafana.example.com";
	expect(traceUrl("0".repeat(32))).toBeUndefined();
	expect(traceUrl("abc")).toBeUndefined();
});

test("responses carry the link of their own trace, including streamed bodies", async () => {
	process.env.OTEL_TRACE_URL = "https://grafana.example.com/t/{traceId}";
	const handle = instrumentRequest(async request =>
		new URL(request.url).pathname === "/immutable"
			? Response.error()
			: new Response(new URL(request.url).pathname === "/stream" ? "body" : null, { status: 200 }),
	);
	for (const path of ["/stream", "/empty"]) {
		const response = await handle(new Request(`http://x${path}`));
		await response.text();
		expect(response.headers.get("x-trace-url")).toMatch(
			/^https:\/\/grafana\.example\.com\/t\/[0-9a-f]{32}$/,
		);
	}
	const a = await handle(new Request("http://x/stream"));
	const b = await handle(new Request("http://x/stream"));
	await Promise.all([a.text(), b.text()]);
	expect(a.headers.get("x-trace-url")).not.toBe(b.headers.get("x-trace-url"));
});
