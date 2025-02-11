import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const { messages } = await request.json();

    const response = await fetch(
      'http://XXXXXXXXXXXXXXXXXXXX:11434/api/chat',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama3.1:8b',
          messages: messages,
        }),
      },
    );

    // Create a TransformStream to process the response
    const stream = new TransformStream({
      async transform(chunk, controller) {
        const text = new TextDecoder().decode(chunk);
        const lines = text.split('\n');

        for (const line of lines) {
          if (line.trim() === '') continue;

          const data = JSON.parse(line);
          if (data.message?.content) {
            // Send just the content to the frontend
            controller.enqueue(data.message.content);
          }
        }
      },
    });

    // Pipe the response through our transform stream
    const readable = response.body?.pipeThrough(stream);
    return new NextResponse(readable);
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to fetch from Ollama' },
      { status: 500 },
    );
  }
}
