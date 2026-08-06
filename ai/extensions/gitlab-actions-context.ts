import { Type } from "@earendil-works/pi-ai";
import type { ApiKeyCredential, AuthContext, AuthInteraction, AuthResult } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { jsonRequest, makeApiKeyProvider, normalizeBaseUrl, readAuth } from "./_integration-helpers";

const PROVIDER_ID = "gitlab-actions-context";

function parseGitLabRef(input: string): { project: string; pipelineId?: string } {
	const text = input.trim();
	if (!text) throw new Error("GitLab project reference is required");
	const urlMatch = text.match(/gitlab\.com\/([^?#]+?)(?:\/-\/pipelines\/(\d+))?(?:[?#].*)?$/i);
	if (urlMatch) return { project: urlMatch[1].replace(/^\//, ""), pipelineId: urlMatch[2] };
	const shorthand = text.match(/^([^#]+?)(?:#(\d+))?$/);
	if (shorthand) return { project: shorthand[1], pipelineId: shorthand[2] };
	throw new Error("Use group/project#pipelineId or a GitLab pipeline URL");
}

async function loginGitLab(interaction: AuthInteraction): Promise<ApiKeyCredential> {
	const baseUrl = await interaction.prompt({ type: "text", message: "GitLab base URL", placeholder: "https://gitlab.com" });
	const token = await interaction.prompt({ type: "secret", message: "GitLab personal access token" });
	return { type: "api_key", key: token.trim(), env: { GITLAB_BASE_URL: normalizeBaseUrl(baseUrl || "https://gitlab.com") } };
}

async function resolveGitLabAuth({ ctx, credential }: { ctx: AuthContext; credential?: ApiKeyCredential }): Promise<AuthResult | undefined> {
	const token = credential?.key?.trim();
	const base = credential?.env?.GITLAB_BASE_URL ?? (await ctx.env("GITLAB_BASE_URL")) ?? "https://gitlab.com";
	if (!token) return undefined;
	const site = normalizeBaseUrl(base);
	return { auth: { apiKey: token, baseUrl: `${site}/api/v4` }, env: { GITLAB_BASE_URL: site }, source: "GitLab auth.json credential" };
}

async function fetchGitLabPipelineContext(ref: string, ctx: { modelRegistry: any; signal?: AbortSignal }) {
	const auth = await readAuth(ctx, PROVIDER_ID);
	const token = auth.auth.apiKey;
	const apiBase = auth.auth.baseUrl ?? "https://gitlab.com/api/v4";
	if (!token) throw new Error("GitLab token is missing. Re-run /login.");

	const { project, pipelineId } = parseGitLabRef(ref);
	const headers = { "PRIVATE-TOKEN": token, Accept: "application/json" };
	const projectId = encodeURIComponent(project);
	let id = pipelineId;
	if (!id) {
		const latestRes = await jsonRequest(`${apiBase}/projects/${projectId}/pipelines?per_page=1`, { headers, signal: ctx.signal, timeoutMs: 30000 });
		if (!latestRes.response.ok) throw new Error(`GitLab pipeline lookup failed (${latestRes.response.status}): ${latestRes.text}`);
		id = Array.isArray(latestRes.json) && latestRes.json[0]?.id ? String(latestRes.json[0].id) : undefined;
	}
	if (!id) throw new Error("No pipeline found for that project");

	const pipelineRes = await jsonRequest(`${apiBase}/projects/${projectId}/pipelines/${encodeURIComponent(id)}`, { headers, signal: ctx.signal, timeoutMs: 30000 });
	if (!pipelineRes.response.ok) throw new Error(`GitLab pipeline lookup failed (${pipelineRes.response.status}): ${pipelineRes.text}`);
	const jobsRes = await jsonRequest(`${apiBase}/projects/${projectId}/pipelines/${encodeURIComponent(id)}/jobs`, { headers, signal: ctx.signal });
	const pipeline = pipelineRes.json as any;
	const jobs = Array.isArray(jobsRes.json) ? jobsRes.json : [];
	const jobSummary = jobs.map((job: any) => `${job.name}: ${job.status}${job.allow_failure ? " (allow_failure)" : ""}`).slice(0, 12);

	const lines = [
		`**GitLab pipeline** ${project}#${id}`,
		`- **Status:** ${pipeline.status ?? "unknown"}`,
		`- **Ref:** ${pipeline.ref ?? "unknown"}`,
		`- **SHA:** ${pipeline.sha ?? "unknown"}`,
		`- **Source:** ${pipeline.source ?? "unknown"}`,
		`- **User:** ${pipeline.user?.name ?? pipeline.user?.username ?? "unknown"}`,
		`- **Web URL:** ${pipeline.web_url ?? "unknown"}`,
		`- **Jobs:** ${jobs.length}`,
	];

	if (jobSummary.length) {
		lines.push("\n**Job summary**", ...jobSummary.map((line) => `- ${line}`));
	}

	return lines.join("\n");
}

export default function (pi: ExtensionAPI) {
	pi.registerProvider(makeApiKeyProvider(PROVIDER_ID, "GitLab", loginGitLab, resolveGitLabAuth));

	pi.registerTool({
		name: "gitlab_pipeline_context",
		label: "GitLab Pipeline Context",
		description: "Fetch status for a GitLab pipeline.",
		promptSnippet: "Get status from a GitLab pipeline",
		parameters: Type.Object({ ref: Type.String({ description: "group/project#pipelineId or pipeline URL" }) }),
		async execute(_toolCallId, params, signal, _onUpdate, ctx) {
			return { content: [{ type: "text", text: await fetchGitLabPipelineContext(params.ref, { modelRegistry: ctx.modelRegistry, signal }) }], details: {} };
		},
	});

	pi.registerCommand("gitlab-context", {
		description: "Get status for a GitLab pipeline or latest pipeline in a project",
		handler: async (args, ctx) => {
			const ref = args?.trim() || (await ctx.ui.input("GitLab project or pipeline reference:", ""))?.trim();
			if (!ref) return ctx.ui.notify("No GitLab reference provided.", "warning");
			try {
				ctx.ui.notify(await fetchGitLabPipelineContext(ref, { modelRegistry: ctx.modelRegistry, signal: ctx.signal }), "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			}
		},
	});

	pi.registerCommand("gitlab-pipeline-context", {
		description: "Get status for a GitLab pipeline",
		handler: async (args, ctx) => {
			const ref = args?.trim() || (await ctx.ui.input("GitLab pipeline reference:", ""))?.trim();
			if (!ref) return ctx.ui.notify("No GitLab pipeline reference provided.", "warning");
			try {
				ctx.ui.notify(await fetchGitLabPipelineContext(ref, { modelRegistry: ctx.modelRegistry, signal: ctx.signal }), "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			}
		},
	});
}
