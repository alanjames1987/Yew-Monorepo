'use client';

import { useState } from 'react';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export default function Home() {
  const [query, setQuery] = useState('');
  const [conversations, setConversations] = useState([
    'Chat with AI',
    'Recent conversation 1',
    'Recent conversation 2',
  ]);

  return (
    <div className="flex h-screen">
      {/* Sidebar */}
      <Sheet>
        <SheetTrigger asChild>
          <Button className="absolute left-4 top-4 md:hidden">☰</Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-64 p-4">
          <h2 className="mb-4 text-lg font-bold">Conversations</h2>
          <ul className="space-y-2">
            {conversations.map((conv, idx) => (
              <li
                key={idx}
                className="cursor-pointer rounded-md bg-gray-100 p-2"
              >
                {conv}
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>

      {/* Main Content */}
      <div className="flex flex-1 flex-col p-6">
        <h1 className="mb-4 text-2xl font-bold">Chat</h1>
        <div className="flex-1 overflow-auto rounded-lg bg-gray-100 p-4">
          {/* Chat history will go here */}
          <p className="text-gray-500">Start a conversation...</p>
        </div>
        <div className="mt-4">
          <Textarea
            className="w-full"
            placeholder="Type your message..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button className="mt-2 w-full">Send</Button>
        </div>
      </div>
    </div>
  );
}
