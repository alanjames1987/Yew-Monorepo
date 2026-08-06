import { Type } from "@earendil-works/pi-ai";
import type { ApiKeyCredential, AuthContext, AuthInteraction, AuthResult } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { jsonRequest, makeApiKeyProvider, readAuth, type ToolContext } from "./_integration-helpers";

const PROVIDER_ID = "trello-context";
const BASE_URL = "https://api.trello.com/1";

interface TrelloBoard {
	id: string;
	name: string;
	url?: string;
}

function parseTrelloCardRef(input: string): string {
	const text = input.trim();
	if (!text) throw new Error("Trello card reference is required");
	const urlMatch = text.match(/trello\.com\/(?:c|card)\/([A-Za-z0-9]+)/i);
	if (urlMatch) return urlMatch[1];
	return text.replace(/^#/, "");
}

function normalizeBoardId(value: string): string {
	const text = value.trim();
	if (!text) throw new Error("Trello board is required");
	const urlMatch = text.match(/trello\.com\/(?:b|board)\/([A-Za-z0-9]+)/i);
	if (urlMatch) return urlMatch[1];
	return text;
}

function boardFilterParams(key: string, token: string, boardId: string) {
	const url = new URL(`${BASE_URL}/boards/${encodeURIComponent(boardId)}/cards`);
	url.searchParams.set("key", key);
	url.searchParams.set("token", token);
	url.searchParams.set("fields", "name,desc,url,idBoard,idList,idShort,dateLastActivity,closed,shortLink");
	url.searchParams.set("list", "true");
	url.searchParams.set("list_fields", "name,closed");
	url.searchParams.set("members", "true");
	url.searchParams.set("member_fields", "fullName,username");
	url.searchParams.set("labels", "true");
	url.searchParams.set("checklists", "all");
	url.searchParams.set("actions", "commentCard,updateCard");
	url.searchParams.set("action_fields", "date,type,data,memberCreator");
	url.searchParams.set("action_limit", "10");
	return url;
}

async function listAccessibleBoards(key: string, token: string, signal?: AbortSignal): Promise<TrelloBoard[]> {
	const url = new URL(`${BASE_URL}/members/me/boards`);
	url.searchParams.set("key", key);
	url.searchParams.set("token", token);
	url.searchParams.set("fields", "name,url,closed");
	url.searchParams.set("filter", "open");

	const { response, json, text } = await jsonRequest(url.toString(), { signal, timeoutMs: 30000 });
	if (!response.ok) throw new Error(`Trello board lookup failed (${response.status}): ${text}`);
	return (Array.isArray(json) ? json : []).map((board: any) => ({ id: board.id, name: board.name, url: board.url }));
}

async function loginTrello(interaction: AuthInteraction): Promise<ApiKeyCredential> {
	const key = await interaction.prompt({ type: "secret", message: "Trello API key" });
	const token = await interaction.prompt({ type: "secret", message: "Trello token" });
	const boards = await listAccessibleBoards(key.trim(), token.trim(), interaction.signal);

	let boardId: string | undefined;
	let boardName: string | undefined;
	let boardUrl: string | undefined;
	if (boards.length > 0) {
		const choice = await interaction.prompt({
			type: "select",
			message: "Which Trello board should this extension use?",
			options: boards.map((board) => ({ id: board.id, label: board.name, description: board.url })),
		});
		if (!choice) throw new Error("Board selection cancelled");
		const selected = boards.find((board) => board.id === choice);
		if (selected) {
			boardId = selected.id;
			boardName = selected.name;
			boardUrl = selected.url;
		}
	} else {
		const manualBoard = await interaction.prompt({
			type: "text",
			message: "Trello board URL, short link, or board ID",
			placeholder: "https://trello.com/b/...",
		});
		const normalized = normalizeBoardId(manualBoard);
		boardId = normalized;
		boardName = normalized;
	}

	const credential: ApiKeyCredential = { type: "api_key", key: token.trim(), env: { TRELLO_KEY: key.trim() } };
	if (boardId) credential.env!.TRELLO_BOARD_ID = boardId;
	if (boardName) credential.env!.TRELLO_BOARD_NAME = boardName;
	if (boardUrl) credential.env!.TRELLO_BOARD_URL = boardUrl;
	return credential;
}

async function resolveTrelloAuth({ credential }: { ctx: AuthContext; credential?: ApiKeyCredential }): Promise<AuthResult | undefined> {
	const key = credential?.env?.TRELLO_KEY?.trim();
	const token = credential?.key?.trim();
	if (!key || !token) return undefined;
	const env: Record<string, string> = { TRELLO_KEY: key };
	const boardId = credential?.env?.TRELLO_BOARD_ID?.trim();
	const boardName = credential?.env?.TRELLO_BOARD_NAME?.trim();
	const boardUrl = credential?.env?.TRELLO_BOARD_URL?.trim();
	if (boardId) env.TRELLO_BOARD_ID = boardId;
	if (boardName) env.TRELLO_BOARD_NAME = boardName;
	if (boardUrl) env.TRELLO_BOARD_URL = boardUrl;
	return {
		auth: { apiKey: token, baseUrl: BASE_URL },
		env,
		source: "Trello auth.json credential",
	};
}

async function getTrelloAuth(ctx: ToolContext) {
	const auth = await readAuth(ctx, PROVIDER_ID);
	const key = auth.env?.TRELLO_KEY?.trim();
	const token = auth.auth.apiKey?.trim();
	const boardId = auth.env?.TRELLO_BOARD_ID?.trim();
	if (!key || !token) throw new Error("Trello credentials are incomplete. Re-run /login.");
	if (!boardId) throw new Error("Trello board is not configured. Re-run /login and choose a board.");
	return { key, token, boardId, boardName: auth.env?.TRELLO_BOARD_NAME, boardUrl: auth.env?.TRELLO_BOARD_URL };
}

function summarizeCard(card: any): string {
	const labels = Array.isArray(card.labels) ? card.labels.map((l: any) => l.name).filter(Boolean) : [];
	const members = Array.isArray(card.members) ? card.members.map((m: any) => m.fullName || m.username).filter(Boolean) : [];
	const checklistCount = Array.isArray(card.checklists) ? card.checklists.length : 0;
	const comments = Array.isArray(card.actions) ? card.actions.filter((a: any) => a.type === "commentCard").slice(0, 5) : [];

	const lines = [
		`**Trello card** ${card.name}`,
		`- **URL:** ${card.url}`,
		`- **Board:** ${card.boardName ?? card.idBoard ?? "unknown"}`,
		`- **List:** ${card.list?.name ?? card.listName ?? card.idList ?? "unknown"}`,
		`- **Closed:** ${card.closed ? "yes" : "no"}`,
		`- **Labels:** ${labels.length ? labels.join(", ") : "none"}`,
		`- **Members:** ${members.length ? members.join(", ") : "none"}`,
		`- **Checklists:** ${checklistCount}`,
		`- **Last activity:** ${card.dateLastActivity ?? "unknown"}`,
	];

	if (card.desc?.trim()) {
		lines.push("\n**Description**", card.desc.trim());
	}
	if (comments.length) {
		lines.push("\n**Recent comments**");
		for (const comment of comments) {
			const message = comment.data?.text ?? comment.data?.card?.text ?? "";
			if (message) lines.push(`- ${message}`);
		}
	}

	return lines.join("\n");
}

async function fetchTrelloCard(ref: string, ctx: ToolContext) {
	const { key, token, boardId, boardName } = await getTrelloAuth(ctx);
	const cardsUrl = boardFilterParams(key, token, boardId);
	const boardUrl = new URL(`${BASE_URL}/boards/${encodeURIComponent(boardId)}`);
	boardUrl.searchParams.set("key", key);
	boardUrl.searchParams.set("token", token);
	boardUrl.searchParams.set("fields", "name,url");

	const [cardsRes, boardRes] = await Promise.all([
		jsonRequest(cardsUrl.toString(), { signal: ctx.signal, timeoutMs: 30000 }),
		jsonRequest(boardUrl.toString(), { signal: ctx.signal, timeoutMs: 30000 }),
	]);
	if (!cardsRes.response.ok) throw new Error(`Trello board card lookup failed (${cardsRes.response.status}): ${cardsRes.text}`);
	if (!boardRes.response.ok) throw new Error(`Trello board lookup failed (${boardRes.response.status}): ${boardRes.text}`);

	const cards = Array.isArray(cardsRes.json) ? cardsRes.json : [];
	const cardId = parseTrelloCardRef(ref);
	const card = cards.find((entry: any) => entry.id === cardId || entry.shortLink === cardId || entry.idShort === cardId || entry.url === ref || entry.url?.includes(cardId));
	if (!card) throw new Error("Card not found on the configured Trello board.");

	card.boardName = boardRes.json?.name ?? boardName;
	card.boardUrl = boardRes.json?.url;
	return summarizeCard(card);
}

async function fetchRecentTrelloCards(limit: number, ctx: ToolContext) {
	const { key, token, boardId, boardName } = await getTrelloAuth(ctx);
	const cardsUrl = boardFilterParams(key, token, boardId);
	const boardUrl = new URL(`${BASE_URL}/boards/${encodeURIComponent(boardId)}`);
	boardUrl.searchParams.set("key", key);
	boardUrl.searchParams.set("token", token);
	boardUrl.searchParams.set("fields", "name,url");

	const [cardsRes, boardRes] = await Promise.all([
		jsonRequest(cardsUrl.toString(), { signal: ctx.signal, timeoutMs: 30000 }),
		jsonRequest(boardUrl.toString(), { signal: ctx.signal, timeoutMs: 30000 }),
	]);
	if (!cardsRes.response.ok) throw new Error(`Trello board card lookup failed (${cardsRes.response.status}): ${cardsRes.text}`);
	if (!boardRes.response.ok) throw new Error(`Trello board lookup failed (${boardRes.response.status}): ${boardRes.text}`);

	const cards = (Array.isArray(cardsRes.json) ? cardsRes.json : [])
		.sort((a: any, b: any) => String(b.dateLastActivity ?? "").localeCompare(String(a.dateLastActivity ?? "")))
		.slice(0, limit)
		.map((card: any) => ({ ...card, boardName: boardRes.json?.name ?? boardName, boardUrl: boardRes.json?.url }));

	if (!cards.length) return "No cards found on the configured Trello board.";

	return cards.map((card: any) => `**${card.name}**\n- ${card.url}\n- Last activity: ${card.dateLastActivity ?? "unknown"}`).join("\n\n");
}

export default function (pi: ExtensionAPI) {
	pi.registerProvider(makeApiKeyProvider(PROVIDER_ID, "Trello", loginTrello, resolveTrelloAuth));

	pi.registerTool({
		name: "trello_ticket_context",
		label: "Trello Ticket Context",
		description: "Fetch context for a Trello card from the configured board.",
		promptSnippet: "Get context from a Trello card",
		parameters: Type.Object({ ref: Type.String({ description: "Trello card URL, card short link, or card ID" }) }),
		async execute(_toolCallId, params, signal, _onUpdate, ctx) {
			return { content: [{ type: "text", text: await fetchTrelloCard(params.ref, { modelRegistry: ctx.modelRegistry, signal }) }], details: {} };
		},
	});

	pi.registerCommand("trello-context", {
		description: "Get context for a Trello card",
		handler: async (args, ctx) => {
			const ref = args?.trim() || (await ctx.ui.input("Trello card URL or short link:", ""))?.trim();
			if (!ref) return ctx.ui.notify("No Trello card reference provided.", "warning");
			try {
				ctx.ui.notify(await fetchTrelloCard(ref, { modelRegistry: ctx.modelRegistry, signal: ctx.signal }), "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			}
		},
	});

	pi.registerTool({
		name: "trello_recent_tickets",
		label: "Trello Recent Tickets",
		description: "List the most recent tickets from the configured Trello board.",
		promptSnippet: "Get the most recent Trello tickets",
		parameters: Type.Object({ limit: Type.Optional(Type.Number({ description: "How many tickets to list" })) }),
		async execute(_toolCallId, params, signal, _onUpdate, ctx) {
			return { content: [{ type: "text", text: await fetchRecentTrelloCards(params.limit ?? 5, { modelRegistry: ctx.modelRegistry, signal }) }], details: {} };
		},
	});

	pi.registerCommand("trello-recent", {
		description: "List the most recent Trello tickets from the configured board",
		handler: async (args, ctx) => {
			const limit = Number(args?.trim() || "5") || 5;
			try {
				ctx.ui.notify(await fetchRecentTrelloCards(limit, { modelRegistry: ctx.modelRegistry, signal: ctx.signal }), "info");
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
			}
		},
	});
}
