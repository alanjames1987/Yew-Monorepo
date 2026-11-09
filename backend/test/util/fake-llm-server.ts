import * as http from 'http';
import { AddressInfo } from 'net';

// A local stand-in for the OpenAI, Anthropic and Ollama HTTP APIs, so
// tests exercise the real LangChain adapters end to end (request shape,
// auth header, response parsing) without calling a real provider. Point
// a config's baseUrl at `server.url` (OpenAI: `${url}/v1`).
//
// Only the calls save-time validation and search summaries make are
// implemented: one chat completion per provider, plus OpenAI embeddings.
// Anything else 404s.

export const FAKE_LLM_API_KEY = 'sk-fake-good-key';
export const FAKE_LLM_MODEL = 'fake-model';
export const FAKE_LLM_EMBEDDING_DIMENSION = 8;

export interface FakeLlmServer {
  url: string;
  // Paths of every request received, in order
  requests: string[];
  // Parsed JSON body of each request, same order as `requests`
  bodies: any[];
  close(): Promise<void>;
}

function sendJson(res: http.ServerResponse, status: number, body: any) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function handleOpenAiChat(body: any, req: http.IncomingMessage, res: any) {
  if (req.headers.authorization !== `Bearer ${FAKE_LLM_API_KEY}`) {
    return sendJson(res, 401, {
      error: {
        message: 'Incorrect API key provided',
        type: 'invalid_request_error',
        code: 'invalid_api_key',
      },
    });
  }
  if (body.model !== FAKE_LLM_MODEL) {
    return sendJson(res, 404, {
      error: {
        message: `The model '${body.model}' does not exist`,
        type: 'invalid_request_error',
        code: 'model_not_found',
      },
    });
  }
  return sendJson(res, 200, {
    id: 'chatcmpl-fake',
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: body.model,
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: 'OK' },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 },
  });
}

function handleOpenAiEmbeddings(
  body: any,
  req: http.IncomingMessage,
  res: any,
) {
  if (req.headers.authorization !== `Bearer ${FAKE_LLM_API_KEY}`) {
    return sendJson(res, 401, {
      error: { message: 'Incorrect API key provided', code: 'invalid_api_key' },
    });
  }
  const inputs = Array.isArray(body.input) ? body.input : [body.input];
  const vector = Array.from(
    { length: FAKE_LLM_EMBEDDING_DIMENSION },
    (_, i) => (i + 1) / 10,
  );
  // The OpenAI SDK asks for base64 by default and decodes it itself
  const embedding =
    body.encoding_format === 'base64'
      ? Buffer.from(new Float32Array(vector).buffer).toString('base64')
      : vector;
  return sendJson(res, 200, {
    object: 'list',
    data: inputs.map((_: any, index: number) => ({
      object: 'embedding',
      index,
      embedding,
    })),
    model: body.model,
    usage: { prompt_tokens: 1, total_tokens: 1 },
  });
}

function handleAnthropicMessages(
  body: any,
  req: http.IncomingMessage,
  res: any,
) {
  if (req.headers['x-api-key'] !== FAKE_LLM_API_KEY) {
    return sendJson(res, 401, {
      type: 'error',
      error: { type: 'authentication_error', message: 'invalid x-api-key' },
    });
  }
  if (body.model !== FAKE_LLM_MODEL) {
    return sendJson(res, 404, {
      type: 'error',
      error: { type: 'not_found_error', message: `model: ${body.model}` },
    });
  }
  if (body.stream) {
    return sendAnthropicStream(res, body.model, ['O', 'K']);
  }
  return sendJson(res, 200, {
    id: 'msg_fake',
    type: 'message',
    role: 'assistant',
    model: body.model,
    content: [{ type: 'text', text: 'OK' }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 5, output_tokens: 1 },
  });
}

// A minimal but real Anthropic SSE stream - just enough event types for
// @langchain/anthropic's stream parser to assemble "OK" back out of two
// separate text_delta chunks, proving actual incremental delivery (not
// one mega-chunk) reaches the caller.
function sendAnthropicStream(res: any, model: string, chunks: string[]) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (event: string, data: any) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  send('message_start', {
    type: 'message_start',
    message: {
      id: 'msg_fake',
      type: 'message',
      role: 'assistant',
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 5, output_tokens: 0 },
    },
  });
  send('content_block_start', {
    type: 'content_block_start',
    index: 0,
    content_block: { type: 'text', text: '' },
  });
  for (const text of chunks) {
    send('content_block_delta', {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text },
    });
  }
  send('content_block_stop', { type: 'content_block_stop', index: 0 });
  send('message_delta', {
    type: 'message_delta',
    delta: { stop_reason: 'end_turn', stop_sequence: null },
    usage: { output_tokens: chunks.length },
  });
  send('message_stop', { type: 'message_stop' });
  res.end();
}

function handleOllamaChat(body: any, res: any) {
  if (body.model !== FAKE_LLM_MODEL) {
    return sendJson(res, 404, { error: `model '${body.model}' not found` });
  }
  const base = { model: body.model, created_at: new Date().toISOString() };
  const lines = [
    { ...base, message: { role: 'assistant', content: 'OK' }, done: false },
    {
      ...base,
      message: { role: 'assistant', content: '' },
      done: true,
      done_reason: 'stop',
      prompt_eval_count: 5,
      eval_count: 1,
    },
  ];
  if (body.stream === false) {
    return sendJson(res, 200, { ...lines[1], message: lines[0].message });
  }
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
  res.end(lines.map((line) => JSON.stringify(line)).join('\n') + '\n');
}

export async function startFakeLlmServer(): Promise<FakeLlmServer> {
  const requests: string[] = [];
  const bodies: any[] = [];

  const server = http.createServer(async (req, res) => {
    const path = (req.url || '').split('?')[0];
    requests.push(path);
    const body = await readBody(req);
    bodies.push(body);

    if (req.method === 'POST' && path === '/v1/chat/completions') {
      return handleOpenAiChat(body, req, res);
    }
    if (req.method === 'POST' && path === '/v1/embeddings') {
      return handleOpenAiEmbeddings(body, req, res);
    }
    if (req.method === 'POST' && path === '/v1/messages') {
      return handleAnthropicMessages(body, req, res);
    }
    if (req.method === 'POST' && path === '/api/chat') {
      return handleOllamaChat(body, res);
    }
    return sendJson(res, 404, { error: `no fake route for ${path}` });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    bodies,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
