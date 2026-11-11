import { env } from './env';

export type ModelRole = 'generation' | 'judge';

/**
 * Generation and judging deliberately default to different providers
 * (see .env.example / GENERATION_MODEL vs JUDGE_MODEL) - the model that
 * writes synthetic content or golden queries should not also be the one
 * deciding whether a search result matches them, or the loop can end up
 * rewarding artifacts of its own generation process instead of real
 * relevance.
 */
export async function getChatModel(role: ModelRole) {
  const spec = role === 'generation' ? env.generationModel : env.judgeModel;
  const [provider, model] = spec.split(':');

  if (provider === 'anthropic') {
    const { ChatAnthropic } = await import('@langchain/anthropic');
    return new ChatAnthropic({ model, apiKey: env.anthropicApiKey });
  }

  if (provider === 'openai') {
    const { ChatOpenAI } = await import('@langchain/openai');
    return new ChatOpenAI({ model, apiKey: env.openaiApiKey });
  }

  throw new Error(`Unknown model provider "${provider}" in "${spec}" - expected "anthropic:..." or "openai:..."`);
}

/**
 * LangChain's response.content is `string | MessageContentComplex[]` -
 * never assume it's a plain string. Anthropic in particular can return an
 * array of content blocks (e.g. [{type: 'text', text: '...'}]), and
 * String() on that array silently produces "[object Object],[object
 * Object]" instead of throwing - confirmed the hard way generating
 * synthetic content, where every other call returned garbage with no
 * error anywhere.
 */
export function extractText(response: { content: unknown }): string {
  if (typeof response.content === 'string') return response.content;
  if (Array.isArray(response.content)) {
    return response.content
      .map((part) => (typeof part === 'string' ? part : (part as { text?: string }).text ?? ''))
      .join('');
  }
  throw new Error(`Unexpected response.content shape: ${JSON.stringify(response.content)}`);
}
