import http from 'http';
import type { AddressInfo } from 'net';

// A minimal OpenAI-compatible fake server, mirroring the response shapes of
// the backend's test/util/fake-llm-server.ts. The config create endpoints
// validate against the real provider (agent/rag call model.invoke, embedding
// calls embedQuery + provisions an index), so the frontend create tests
// point each config's baseUrl here instead of a real provider / real key.
export const FAKE_LLM_API_KEY = 'sk-fake-good-key';
export const FAKE_LLM_MODEL = 'fake-model';
export const FAKE_LLM_EMBEDDING_DIMENSION = 8;

// OpenAI-style base URL to point a config at this server (started by
// globalSetup on this fixed port). The backend's validation call on config
// create goes here instead of a real provider.
export const FAKE_LLM_BASE_URL = 'http://localhost:8091/v1';

export interface FakeLlmServer {
  url: string;
  close: () => Promise<void>;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function handleChat(
  body: any,
  req: http.IncomingMessage,
  res: http.ServerResponse,
) {
  if (req.headers.authorization !== `Bearer ${FAKE_LLM_API_KEY}`) {
    return sendJson(res, 401, {
      error: { message: 'Incorrect API key provided', code: 'invalid_api_key' },
    });
  }
  if (body.model !== FAKE_LLM_MODEL) {
    return sendJson(res, 404, {
      error: {
        message: `The model '${body.model}' does not exist`,
        code: 'model_not_found',
      },
    });
  }
  return sendJson(res, 200, {
    id: 'chatcmpl-fake',
    object: 'chat.completion',
    created: 1,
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

function handleEmbeddings(
  body: any,
  req: http.IncomingMessage,
  res: http.ServerResponse,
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
  // The OpenAI SDK requests base64 by default and decodes it itself.
  const embedding =
    body.encoding_format === 'base64'
      ? Buffer.from(new Float32Array(vector).buffer).toString('base64')
      : vector;
  return sendJson(res, 200, {
    object: 'list',
    data: inputs.map((_: unknown, index: number) => ({
      object: 'embedding',
      index,
      embedding,
    })),
    model: body.model,
    usage: { prompt_tokens: 1, total_tokens: 1 },
  });
}

export async function startFakeLlmServer(port = 8091): Promise<FakeLlmServer> {
  const server = http.createServer(async (req, res) => {
    const path = (req.url || '').split('?')[0];
    const body = await readBody(req);

    if (req.method === 'POST' && path === '/v1/chat/completions') {
      return handleChat(body, req, res);
    }
    if (req.method === 'POST' && path === '/v1/embeddings') {
      return handleEmbeddings(body, req, res);
    }
    return sendJson(res, 404, { error: `no fake route for ${path}` });
  });

  await new Promise<void>((resolve) =>
    server.listen(port, '127.0.0.1', resolve),
  );
  const addr = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
