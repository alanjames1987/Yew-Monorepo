import { Type } from "@earendil-works/pi-ai";
import type { ApiKeyCredential, AuthContext, AuthInteraction, AuthResult } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { jsonRequest, makeApiKeyProvider } from "./_integration-helpers";

const PROVIDER_ID = "github-pr-context";
const BASE_URL = "https://api.github.com";

function parseRepoRef(input: string): { owner: string; repo: string } {
	const text = input.trim();
	if (!text) throw new Error("GitHub repository reference is required");
	const urlMatch = text.match(/github\.com\/([^/]+)\/([^/]+)/i);
	if (urlMatch) return { owner: urlMatch[1], repo: urlMatch[2].replace(/\.git$/i, "") };
	const shorthand = text.match(/^([^/]+)\/([^#]+)$/);
	if (shorthand) return { owner: shorthand[1], repo: shorthand[2] };
	throw new Error("Use owner/repo or a GitHub repository URL");
}

function parseRunRef(input: string): { owner: string; repo: string; runId: string } {
	const text = input.trim();
	const urlMatch = text.match(/github\.com\/([^/]+)\/([^/]+)\/actions\/runs\/(\d+)/i);
	if (urlMatch) return { owner: urlMatch[1], repo: urlMatch[2], runId: urlMatch[3] };
	const shorthand = text.match(/^([^/]+)\/([^#]+)#(\d+)$/);
	if (shorthand) return { owner: shorthand[1], repo: shorthand[2], runId: shorthand[3] };
	throw new Error("Use owner/repo#runId or a GitHub actions run URL");
}

async function loginGitHub(interaction: AuthInteraction): Promise<ApiKeyCredential> {
	const token = await interaction.prompt({ type: "secret", message: "GitHub personal access token" });
	return { type: "api_key", key: token.trim() };
}

async function resolveGitHubAuth({ credential }: { ctx: AuthContext; credential?: ApiKeyCredential }): Promise<AuthResult | undefined> {
	const token = credential?.key?.trim();
	if (!token) return undefined;
	return { auth: { apiKey: token, baseUrl: BASE_URL }, source: "GitHub auth.json credential" };
}

async function getGitHubToken(ctx: { modelRegistry: any }) {
	const auth = await ctx.modelRegistry.getProviderAuth(PROVIDER_ID);
	const token = auth?.auth?.apiKey?.trim();
	if (!token) throw new Error("GitHub token is missing. Re-run /login.");
	return token;
}

async function resolveRepository(ref: string, token: string, signal?: AbortSignal): Promise<{ owner: string; repo: string }> {
	try {
		return parseRepoRef(ref);
	} catch {
		// search by name
	}

	const text = ref.trim();
	const searchUrl = new URL(`${BASE_URL}/search/repositories`);
	searchUrl.searchParams.set("q", `${text} in:name`);
	searchUrl.searchParams.set("per_page", "10");
	searchUrl.searchParams.set("sort", "updated");
	searchUrl.searchParams.set("order", "desc");
	const { response, json, text: body } = await jsonRequest(searchUrl.toString(), {
		headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
		signal,
		timeoutMs: 30000,
	});
	if (!response.ok) throw new Error(`GitHub repository search failed (${response.status}): ${body}`);
	const items = Array.isArray((json as any)?.items) ? (json as any).items : [];
	const exact = items.find((item: any) => String(item.name).toLowerCase() === text.toLowerCase());
	const chosen = exact ?? items[0];
	if (!chosen) throw new Error(`Could not find a GitHub repository matching "${text}"`);
	return { owner: chosen.owner.login, repo: chosen.name };
}

async function fetchPullRequestContext(ref: string, ctx: { modelRegistry: any; signal?: AbortSignal }) {
	const token = await getGitHubToken(ctx);
	const { owner, repo, runId } = parseRunRef(ref);
	const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
	const prUrl = `${BASE_URL}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${encodeURIComponent(runId)}`;
	const { response, json, text } = await jsonRequest(prUrl, { headers, signal: ctx.signal, timeoutMs: 30000 });
	if (!response.ok) throw new Error(`GitHub PR lookup failed (${response.status}): ${text}`);

	const pr = json as any;
	const [filesRes, reviewsRes, commentsRes] = await Promise.all([
		jsonRequest(`${prUrl}/files?per_page=20`, { headers, signal: ctx.signal }),
		jsonRequest(`${prUrl}/reviews?per_page=20`, { headers, signal: ctx.signal }),
		jsonRequest(`${BASE_URL}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${encodeURIComponent(runId)}/comments?per_page=20`, { headers, signal: ctx.signal }),
	]);

	const files = Array.isArray(filesRes.json) ? filesRes.json : [];
	const reviews = Array.isArray(reviewsRes.json) ? reviewsRes.json : [];
	const comments = Array.isArray(commentsRes.json) ? commentsRes.json : [];
	const reviewSummary = reviews.reduce((acc: Record<string, number>, item: any) => {
		acc[item.state ?? "UNKNOWN"] = (acc[item.state ?? "UNKNOWN"] ?? 0) + 1;
		return acc;
	}, {});

	const lines = [
		`**GitHub PR** ${owner}/${repo}#${runId}`,
		`- **Title:** ${pr.title}`,
		`- **State:** ${pr.state}${pr.draft ? " (draft)" : ""}`,
		`- **Author:** ${pr.user?.login ?? "unknown"}`,
		`- **Base → head:** ${pr.base?.ref ?? "?"} ← ${pr.head?.ref ?? "?"}`,
		`- **Mergeable:** ${pr.mergeable === null ? "unknown" : pr.mergeable ? "yes" : "no"}`,
		`- **Checks:** ${pr.mergeable_state ?? "unknown"}`,
		`- **Changed files:** ${files.length}`,
		`- **Reviews:** ${Object.entries(reviewSummary).map(([k, v]) => `${k.toLowerCase()}:${v}`).join(", ") || "none"}`,
		`- **Comments:** ${comments.length}`,
	];

	if (pr.body?.trim()) {
		lines.push("\n**Description**", pr.body.trim());
	}
	if (files.length) {
		lines.push("\n**Files**");
		for (const file of files.slice(0, 10)) {
			lines.push(`- ${file.filename} (${file.status}${file.changes != null ? `, ${file.changes} changes` : ""})`);
		}
	}

	return lines.join("\n");
}

async function fetchLatestRunContext(ref: string, ctx: { modelRegistry: any; signal?: AbortSignal }) {
	const token = await getGitHubToken(ctx);
	const { owner, repo } = await resolveRepository(ref, token, ctx.signal);
	const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
	const runsUrl = `${BASE_URL}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs?per_page=1`;
	const { response, json, text } = await jsonRequest(runsUrl, { headers, signal: ctx.signal, timeoutMs: 30000 });
	if (!response.ok) throw new Error(`GitHub Actions runs lookup failed (${response.status}): ${text}`);
	const run = Array.isArray((json as any)?.workflow_runs) ? (json as any).workflow_runs[0] : undefined;
	if (!run) throw new Error(`No workflow runs found for ${owner}/${repo}`);

	const runUrl = `${BASE_URL}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${encodeURIComponent(run.id)}`;
	const jobsRes = await jsonRequest(`${runUrl}/jobs?per_page=20`, { headers, signal: ctx.signal, timeoutMs: 30000 });
	const jobs = Array.isArray((jobsRes.json as any)?.jobs) ? (jobsRes.json as any).jobs : [];
	const jobSummary = jobs.map((job: any) => `${job.name}: ${job.status}${job.conclusion ? `/${job.conclusion}` : ""}`).slice(0, 12);

	const lines = [
		`**GitHub Actions run** ${owner}/${repo}#${run.id}`,
		`- **Workflow:** ${run.name ?? run.workflow_id ?? "unknown"}`,
		`- **Status:** ${run.status ?? "unknown"}${run.conclusion ? ` / ${run.conclusion}` : ""}`,
		`- **Event:** ${run.event ?? "unknown"}`,
		`- **Branch:** ${run.head_branch ?? "unknown"}`,
		`- **Commit:** ${run.head_sha ?? "unknown"}`,
		`- **Actor:** ${run.actor?.login ?? "unknown"}`,
		`- **Jobs:** ${jobs.length}`,
	];

	if (jobSummary.length) {
		lines.push("\n**Job summary**", ...jobSummary.map((line) => `- ${line}`));
	}

	return lines.join("\n");
}

export default function (pi: ExtensionAPI) {
	pi.registerProvider(makeApiKeyProvider(PROVIDER_ID, "GitHub", loginGitHub, resolveGitHubAuth));

	pi.registerTool({
		name: "github_pull_request_context",
		label: "GitHub PR Context",
		description: "Fetch context for a GitHub pull request.",
		promptSnippet: "Get context from a GitHub pull request",
		parameters: Type.Object({ ref: Type.String({ description: "owner/repo#123 or pull request URL" }) }),
		async execute(_toolCallId, params, signal, _onUpdate, ctx) {
			return { content: [{ type: "text", text: await fetchPullRequestContext(params.ref, { modelRegistry: ctx.modelRegistry, signal }) }], details: {} };
		},
	});

	pi.registerTool({
		name: "github_latest_run_context",
		label: "GitHub Latest Run Context",
		description: "Fetch the latest GitHub Actions run for a repository.",
		promptSnippet: "Get the latest GitHub Actions run",
		parameters: Type.Object({ ref: Type.String({ description: "owner/repo, repo URL, or repository name" }) }),
		async execute(_toolCallId, params, signal, _onUpdate, ctx) {
			return { content: [{ type: "text", text: await fetchLatestRunContext(params.ref, { modelRegistry: ctx.modelRegistry, signal }) }], details: {} };
		},
	});

	pi.registerCommand("github-context", {
		description: "Get GitHub context for a PR or latest workflow run",
		handler: async (_args, ctx) => {
			const kind = await ctx.ui.select("What GitHub context do you want?", ["Pull request", "Latest workflow run"]);
			if (!kind) return;
			const refLabel = kind === "Pull request" ? "GitHub pull request (owner/repo#123 or URL):" : "GitHub repository (owner/repo, URL, or name):";
			const ref = (await ctx.ui.input(refLabel, ""))?.trim();
			if (!ref) return ctx.ui.notify("No GitHub reference provided.", "warning");
			try {
				const text = kind === "Pull request"
					? await fetchPullRequestContext(ref, { modelRegistry: ctx.modelRegistry, signal: ctx.signal })
					: await fetchLatestRunContext(ref, { modelRegistry: ctx.modelRegistry, signal: ctx.signal });
				ctx.ui.notify(text, "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			}
		},
	});

	pi.registerCommand("github-pr-context", {
		description: "Get context for a GitHub pull request",
		handler: async (args, ctx) => {
			const ref = args?.trim() || (await ctx.ui.input("GitHub pull request (owner/repo#123 or URL):", ""))?.trim();
			if (!ref) return ctx.ui.notify("No GitHub pull request reference provided.", "warning");
			try {
				ctx.ui.notify(await fetchPullRequestContext(ref, { modelRegistry: ctx.modelRegistry, signal: ctx.signal }), "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			}
		},
	});

	pi.registerCommand("github-latest-run", {
		description: "Get the latest GitHub Actions run for a repository",
		handler: async (args, ctx) => {
			const ref = args?.trim() || (await ctx.ui.input("GitHub repository (owner/repo, URL, or name):", ""))?.trim();
			if (!ref) return ctx.ui.notify("No GitHub repository provided.", "warning");
			try {
				ctx.ui.notify(await fetchLatestRunContext(ref, { modelRegistry: ctx.modelRegistry, signal: ctx.signal }), "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			}
		},
	});
}
