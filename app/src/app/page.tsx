'use client';

import { useState, useEffect } from 'react';

import Image from 'next/image';
import Link from 'next/link';

import { useTheme } from 'next-themes';

import {
  MessageSquare,
  PanelLeftClose,
  PanelRightClose,
  Settings,
  SendHorizonal,
  Moon,
  Sun,
} from 'lucide-react';

import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(query);
    if (media.matches !== matches) {
      setMatches(media.matches);
    }

    const listener = () => setMatches(media.matches);
    window.addEventListener('resize', listener);
    return () => window.removeEventListener('resize', listener);
  }, [matches, query]);

  return matches;
}

export function ModeToggle() {
  const { setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          className="rounded-full border-border"
          variant="outline"
          size="icon"
        >
          <Sun className="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          <span className="sr-only">Toggle theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="border-border">
        <DropdownMenuItem onClick={() => setTheme('light')}>
          Light
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme('dark')}>
          Dark
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme('system')}>
          System
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function HomePage() {
  // ui element states

  const isMobile = useMediaQuery('(max-width: 768px)');

  const [isSidebarVisible, setIsSidebarVisible] = useState(!isMobile);

  const [logo, setLogo] = useState('');

  // ui element inputs

  const [query, setQuery] = useState('');

  // data sources

  const [user, setUser] = useState({
    _id: '1',
    name: 'User Name',
    username: 'user',
    email: 'user@example.com',
    avatar: '/placeholder-avatar.jpg',
  });

  const [conversations, setConversations] = useState([
    { _id: '1', title: 'First Conversation', active: false },
    { _id: '2', title: 'Questions about React', active: false },
    { _id: '3', title: 'Tailwind Help', active: false },
  ]);

  const [messages, setMessages] = useState([
    {
      _id: '1',
      role: 'user',
      content: 'Hello, how are you?',
      createdAt: new Date(),
    },
    {
      _id: '2',
      role: 'assistant',
      content: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. In massa dolor, pretium et felis non, aliquet feugiat tellus. Proin eu lorem in odio mollis auctor. Curabitur fermentum aliquet neque, quis efficitur eros lacinia sed. In in mi ultricies, luctus dolor eget, aliquet sapien. Ut nec porttitor magna, a gravida lectus. Ut faucibus, sapien et hendrerit laoreet, lacus elit rhoncus orci, a mattis erat justo id justo. Praesent sodales tincidunt ultrices. Aenean sagittis magna quis porttitor volutpat. Vestibulum ornare lectus vitae turpis efficitur, at egestas ex fringilla. Vestibulum sapien nunc, lacinia quis ullamcorper ut, sagittis nec neque.',
      createdAt: new Date(),
    },
  ]);

  // useEffect

  useEffect(() => {
    setIsSidebarVisible(!isMobile);
  }, [isMobile]);

  // event handlers

  const search = async () => {
    const body = {
      query: query || '',
      messages: messages || [],
    };

    const response = await fetch('/api/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    const reader = response.body!.getReader();

    let result = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      result += new TextDecoder().decode(value);
    }

    setMessages([
      ...messages,
      {
        _id: '2',
        role: 'agent',
        content: result,
        createdAt: new Date(),
      },
    ]);
  };

  const onNewChatClick = () => {
    alert('onNewChatClick');
  };

  const onConversationClick = (_id: string) => {
    alert(`onConversationClick: ${_id}`);
  };

  const onInputDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      search();
    }
  };

  const onSearchClick = () => {
    search();
  };

  // render

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar */}
      <div
        className={`fixed flex h-screen w-80 flex-col border-r border-border bg-background transition-transform duration-300 ease-in-out ${isSidebarVisible ? 'translate-x-0' : '-translate-x-full'} z-30`}
      >
        {logo && (
          <div className="flex border-b border-border p-2">
            <div className="relative h-16 w-full">
              <Image
                src={logo}
                alt="Logo"
                width={200}
                height={64}
                className="h-full w-full object-contain"
                priority
              />
            </div>
          </div>
        )}

        {/* Top buttons */}
        <div className="m-2 flex justify-between">
          {/* Hide sidebar button */}
          <Button
            className="h-12 w-12 rounded-full"
            variant="outline"
            onClick={() => setIsSidebarVisible(!isSidebarVisible)}
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>

          <Button
            className="h-12 rounded-full"
            variant="outline"
            onClick={onNewChatClick}
          >
            <MessageSquare className="mr-2 h-4 w-4" />
            New Chat
          </Button>
        </div>

        {/* Conversation list */}
        <div className="flex-1 border-t border-border">
          <ScrollArea className="h-full">
            <div className="p-2">
              {conversations.map((conversation) => (
                <button
                  key={conversation._id}
                  className={`mb-1 w-full rounded-lg p-3 text-left ${
                    conversation.active
                      ? 'bg-secondary'
                      : 'hover:bg-secondary/50'
                  }`}
                  onClick={(e) => onConversationClick(conversation._id)}
                >
                  <span className="line-clamp-1">{conversation.title}</span>
                </button>
              ))}
            </div>
          </ScrollArea>
        </div>

        {/* Bottom buttons */}
        <div className="border-t border-border p-4">
          <div className="flex justify-between">
            <ModeToggle />

            <Link href="/account">
              <div className="flex items-center gap-2">
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger>
                      <div className="flex items-center gap-2">
                        <Avatar className="h-8 w-8">
                          <AvatarImage src={user.avatar} alt={user.name} />
                          <AvatarFallback>{user.name.charAt(0)}</AvatarFallback>
                        </Avatar>
                        <span className="text-sm font-medium">
                          {user.name || user.username || user.email}
                        </span>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>{user.name}</p>
                      <p>{user.username}</p>
                      <p>{user.email}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
            </Link>

            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link href="/account">
                    <Button
                      variant="outline"
                      className="rounded-full"
                      size="icon"
                    >
                      <Settings className="h-4 w-4" />
                    </Button>
                  </Link>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Settings</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </div>
      </div>

      {/* Mobile Overlay */}
      <div
        className={`fixed inset-0 z-20 bg-black/50 transition-opacity duration-300 ${isMobile && isSidebarVisible ? 'opacity-100' : 'pointer-events-none opacity-0'} `}
        onClick={() => setIsSidebarVisible(false)}
      />

      {/* Main Content */}
      <div
        className={`relative flex w-full flex-1 flex-col transition-[margin] duration-300 ease-in-out ${isSidebarVisible && !isMobile ? 'ml-80' : 'ml-0'} `}
      >
        {/* Show sidebar button */}
        <Button
          className="fixed left-2 top-2 z-10 h-12 w-12 rounded-full p-0"
          variant="outline"
          onClick={() => setIsSidebarVisible(true)}
        >
          <PanelRightClose className="h-4 w-4" />
        </Button>

        {/* Chat Messages Area */}
        <ScrollArea className="flex-1">
          <div className="mx-auto max-w-3xl">
            {true && (
              <div className="pt-32 text-center text-muted-foreground">
                <p>Start a new conversation</p>
                <Button variant="outline" className="mt-6">
                  <MessageSquare className="mr-2" />
                  New Chat
                </Button>
              </div>
            )}
            {messages.map((result) => (
              <div key={result._id} className="m-4">
                {/* user */}
                {result.role === 'user' && (
                  <div className="ml-auto mt-4 flex w-max max-w-[75%] flex-col gap-2 rounded-lg bg-primary px-3 py-2 text-primary-foreground">
                    {result.content}
                  </div>
                )}

                {/* assistant */}
                {result.role === 'assistant' && (
                  <div className="mt-4 flex w-max max-w-[75%] flex-col gap-2 rounded-lg bg-muted px-3 py-2">
                    {result.content}
                  </div>
                )}
              </div>
            ))}
          </div>
        </ScrollArea>

        {/* Input Area */}
        <div className="border-t border-border p-4">
          <div className="mx-auto flex max-w-3xl gap-2">
            <Input
              placeholder="Search..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => onInputDown(e)}
              className="flex-1"
            />
            <Button onClick={onSearchClick}>
              <SendHorizonal className="mr-2 h-4 w-4" />
              Send
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
