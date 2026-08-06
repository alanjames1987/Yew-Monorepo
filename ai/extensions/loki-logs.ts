import { Type } from "@earendil-works/pi-ai";
import type { ApiKeyCredential, AuthContext, AuthInteraction, AuthResult } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { jsonRequest, makeApiKeyProvider, normalizeBaseUrl, readAuth, withTrailingSlash } from "./_integration-helpers";

const PROVIDER_ID = "loki-logs";

async function loginLoki(interaction: AuthInteraction): Promise<ApiKeyCredential> {
	const server = await interaction.prompt({ type: "text", message: "Loki base URL", placeholder: "https://loki.example.com" });
	const token = await interaction.prompt({ type: "secret", message: "Loki bearer token (leave blank if none)", placeholder: "optional" });
	const credential: ApiKeyCredential = { type: "api_key" };
	if (token.trim()) credential.key = token.trim();
	credential.env = { LOKI_BASE_URL: normalizeBaseUrl(server) };
	return credential;
}

async function resolveLokiAuth({ ctx, credential }: { ctx: AuthContext; credential?: ApiKeyCredential }): Promise<AuthResult | undefined> {
	const base = credential?.env?.LOKI_BASE_URL ?? (await ctx.env("LOKI_BASE_URL"));
	if (!base) return undefined;
	const token = credential?.key?.trim() ?? (await ctx.env("LOKI_BEARER_TOKEN"));
	return { auth: { apiKey: token, baseUrl: normalizeBaseUrl(base) }, env: { LOKI_BASE_URL: normalizeBaseUrl(base) }, source: "Loki auth.json credential" };
}

function formatTimestamp(ns: string): string {
	const ms = Math.floor(Number(ns) / 1e6);
	return new Date(ms).toISOString();
}

async function fetchLokiLogs(query: string, minutes: number, ctx: { modelRegistry: any; signal?: AbortSignal }) {
	const auth = await readAuth(ctx, PROVIDER_ID, false);
	const base = auth.auth.baseUrl ?? auth.env?.LOKI_BASE_URL;
	if (!base) throw new Error("Loki base URL is missing. Re-run /login.");

	const url = new URL("/loki/api/v1/query_range", withTrailingSlash(base));
	const now = Date.now();
	url.searchParams.set("query", query);
	url.searchParams.set("start", String((now - minutes * 60_000) * 1_000_000));
	url.searchParams.set("end", String(now * 1_000_000));
	url.searchParams.set("limit", "200");
	url.searchParams.set("direction", "BACKWARD");

	const headers: Record<string, string> = { Accept: "application/json" };
	if (auth.auth.apiKey) headers.Authorization = `Bearer ${auth.auth.apiKey}`;
	const { response, json, text } = await jsonRequest(url.toString(), { headers, signal: ctx.signal, timeoutMs: 30000 });
	if (!response.ok) throw new Error(`Loki query failed (${response.status}): ${text}`);

	const result = json?.data?.result ?? [];
	const lines = [`**Loki query** ${query}`, `- **Window:** last ${minutes}m`, `- **Streams:** ${Array.isArray(result) ? result.length : 0}`];
	for (const stream of result.slice(0, 10)) {
		const labels = Object.entries(stream.stream ?? {}).map(([k, v]) => `${k}=${v}`).join(", ");
		lines.push(`\n**Stream** ${labels || "{}"}`);
		for (const entry of (stream.values ?? []).slice(0, 20)) {
			lines.push(`- ${formatTimestamp(entry[0])}: ${entry[1]}`);
		}
	}
	if (!result.length) lines.push("\nNo log lines matched.");
	return lines.join("\n");
}

export default function (pi: ExtensionAPI) {
	pi.registerProvider(makeApiKeyProvider(PROVIDER_ID, "Loki", loginLoki, resolveLokiAuth));

	pi.registerTool({
		name: "loki_logs",
		label: "Loki Logs",
		description: "Query logs from Loki.",
		promptSnippet: "View Loki logs",
		parameters: Type.Object({
			query: Type.String({ description: "LogQL query" }),
			minutes: Type.Optional(Type.Number({ description: "Lookback window in minutes" })),
		}),
		async execute(_toolCallId, params, signal, _onUpdate, ctx) {
			return { content: [{ type: "text", text: await fetchLokiLogs(params.query, params.minutes ?? 60, { modelRegistry: ctx.modelRegistry, signal }) }], details: {} };
		},
	});

	pi.registerCommand("loki-logs", {
		description: "Query Loki logs",
		handler: async (args, ctx) => {
			const query = args?.trim() || (await ctx.ui.input("LogQL query:", ""))?.trim();
			if (!query) return ctx.ui.notify("No Loki query provided.", "warning");
			const minutesRaw = await ctx.ui.input("Lookback window in minutes:", "60");
			const minutes = Number(minutesRaw || 60) || 60;
			try {
				ctx.ui.notify(await fetchLokiLogs(query, minutes, { modelRegistry: ctx.modelRegistry, signal: ctx.signal }), "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			}
		},
	});
}
