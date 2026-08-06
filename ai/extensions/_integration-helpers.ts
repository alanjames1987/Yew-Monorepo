import { createProvider, openAICompletionsApi, type ApiKeyCredential, type AuthContext, type AuthResult, type AuthInteraction } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

export type ToolContext = Pick<ExtensionContext, "modelRegistry" | "signal" | "ui">;

export function normalizeBaseUrl(input: string, fallbackScheme = "https://"): string {
	let value = input.trim();
	if (!value) throw new Error("Base URL is required");
	if (!/^https?:\/\//i.test(value)) value = `${fallbackScheme}${value}`;
	const url = new URL(value);
	url.hash = "";
	url.search = "";
	return url.toString().replace(/\/$/, "");
}

export function withTrailingSlash(input: string): string {
	return input.endsWith("/") ? input : `${input}/`;
}

export async function readAuth(ctx: ToolContext, providerId: string, requireApiKey = true) {
	const auth = await ctx.modelRegistry.getProviderAuth(providerId);
	if (!auth?.auth || (requireApiKey && !auth.auth.apiKey)) {
		throw new Error(`No credentials configured for ${providerId}. Run /login and choose ${providerId}.`);
	}
	return auth;
}

export function makeApiKeyProvider(
	id: string,
	name: string,
	login: (interaction: AuthInteraction) => Promise<ApiKeyCredential>,
	resolve: (input: { ctx: AuthContext; credential?: ApiKeyCredential }) => Promise<AuthResult | undefined>,
) {
	return createProvider({
		id,
		name,
		auth: {
			apiKey: {
				name,
				login,
				resolve,
			},
		},
		models: [],
		api: openAICompletionsApi(),
	});
}

export async function jsonRequest(url: string, init: RequestInit & { timeoutMs?: number } = {}) {
	const { timeoutMs, ...rest } = init;
	const controller = timeoutMs ? new AbortController() : undefined;
	const timer = timeoutMs ? setTimeout(() => controller?.abort(), timeoutMs) : undefined;
	try {
		const response = await fetch(url, { ...rest, signal: controller?.signal ?? rest.signal });
		const text = await response.text();
		let json: any = undefined;
		if (text) {
			try {
				json = JSON.parse(text);
			} catch {
				json = text;
			}
		}
		return { response, text, json };
	} finally {
		if (timer) clearTimeout(timer);
	}
}

export function compactText(value: unknown): string {
	if (value == null) return "";
	if (typeof value === "string") return value.trim();
	if (Array.isArray(value)) return value.map(compactText).filter(Boolean).join("\n").trim();
	if (typeof value === "object") return JSON.stringify(value, null, 2);
	return String(value);
}

export function registerAuthProvider(pi: ExtensionAPI, provider: ReturnType<typeof createProvider>) {
	pi.registerProvider(provider);
}

export default function () {
	// Shared helper module; intentionally does nothing when loaded as an extension.
}
