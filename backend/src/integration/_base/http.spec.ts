import { sendRequest } from './http';

describe('sendRequest', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function answer(response: Response): void {
    jest.spyOn(global, 'fetch').mockResolvedValue(response);
  }

  function stream(chunks: number, chunkSize: number): ReadableStream {
    let sent = 0;
    return new ReadableStream({
      pull(controller) {
        if (sent === chunks) {
          controller.close();
          return;
        }
        sent++;
        controller.enqueue(new Uint8Array(chunkSize));
      },
    });
  }

  it('passes a response within the limit through whole', async () => {
    answer(new Response('hello', { status: 201, headers: { etag: '"1"' } }));

    const response = await sendRequest('Service', 'https://a.test/', {}, 5);

    expect(response.status).toBe(201);
    expect(response.headers.get('etag')).toBe('"1"');
    await expect(response.text()).resolves.toBe('hello');
  });

  it('refuses a response whose length is over the limit', async () => {
    answer(new Response('hello', { headers: { 'content-length': '6' } }));

    await expect(
      sendRequest('Service', 'https://a.test/', {}, 5),
    ).rejects.toThrow('Service sent more than 5 bytes');
  });

  it('stops reading a body without a length once it passes the limit', async () => {
    answer(new Response(stream(10, 4)));

    const response = await sendRequest('Service', 'https://a.test/', {}, 10);

    await expect(response.arrayBuffer()).rejects.toThrow(
      'Service sent more than 10 bytes',
    );
  });

  it('leaves a response without a body as it is', async () => {
    answer(new Response(null, { status: 304 }));

    const response = await sendRequest('Service', 'https://a.test/', {}, 5);

    expect(response.status).toBe(304);
  });
});
