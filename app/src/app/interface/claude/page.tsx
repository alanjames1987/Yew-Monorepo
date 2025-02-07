'use client';

import { useState, useEffect } from 'react';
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

export default function ChatPage() {
  const isMobile = useMediaQuery('(max-width: 768px)');
  const [isSidebarVisible, setIsSidebarVisible] = useState(!isMobile);
  const [input, setInput] = useState('');

  useEffect(() => {
    setIsSidebarVisible(!isMobile);
  }, [isMobile]);

  const [user, setUser] = useState({
    _id: 1,
    name: 'User Name',
    username: 'user',
    email: 'user@example.com',
    avatar: '/placeholder-avatar.jpg',
  });

  const [conversations, setConversations] = useState([
    { _id: 1, title: 'First Conversation', active: true },
    { _id: 2, title: 'Questions about React', active: false },
    { _id: 3, title: 'Tailwind Help', active: false },
  ]);

  const [searchResults, setSearchResults] = useState([]);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Sidebar */}
      <div
        className={`fixed flex h-screen w-80 flex-col border-r border-border bg-background transition-transform duration-300 ease-in-out ${isSidebarVisible ? 'translate-x-0' : '-translate-x-full'} z-30`}
      >
        {/* Top buttons */}
        <div className="m-2 flex justify-between">
          <Button
            className="h-12 w-12 rounded-full"
            variant="outline"
            onClick={() => setIsSidebarVisible(!isSidebarVisible)}
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>

          <Button className="h-12 rounded-full" variant="outline">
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
            <div className="flex items-center gap-2">
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger>
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={user.avatar} alt={user.name} />
                      <AvatarFallback>{user.name.charAt(0)}</AvatarFallback>
                    </Avatar>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{user.name}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>

              <span className="text-sm font-medium">
                {user.name || user.username || user.email}
              </span>
            </div>

            <ModeToggle />

            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon">
                    <Settings className="h-4 w-4" />
                  </Button>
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
      {isMobile && isSidebarVisible && (
        <div
          className="fixed inset-0 z-20 bg-black/50"
          onClick={() => setIsSidebarVisible(false)}
        />
      )}

      {/* Main Content */}
      <div
        className={`relative flex w-full flex-1 flex-col transition-[margin] duration-300 ease-in-out ${isSidebarVisible ? 'ml-80' : 'ml-0'} `}
      >
        {/* Desktop sidebar button */}
        {!isSidebarVisible && !isMobile && (
          <Button
            className="absolute left-2 top-2 z-10 h-12 w-12 rounded-full p-0"
            variant="outline"
            onClick={() => setIsSidebarVisible(true)}
          >
            <PanelRightClose className="h-4 w-4" />
          </Button>
        )}

        {/* Mobile sidebar button */}
        {!isSidebarVisible && isMobile && (
          <Button
            className="absolute left-2 top-2 z-10 h-12 w-12 rounded-full p-0"
            variant="outline"
            onClick={() => setIsSidebarVisible(true)}
          >
            <PanelRightClose className="h-4 w-4" />
          </Button>
        )}

        {/* Chat Messages Area */}
        <ScrollArea className="flex-1 pl-4 pr-4">
          <div className="mx-auto max-w-3xl">
            <div className="pt-32 text-center text-muted-foreground">
              {isSidebarVisible && 'Sidebar is visible'}
              Start a new conversation
              <br />
              <br />
              <Button variant="outline">
                <MessageSquare className="mr-2" />
                New Chat
              </Button>
            </div>
          </div>
        </ScrollArea>

        {/* Input Area */}
        <div className="border-t border-border p-4">
          <div className="mx-auto flex max-w-3xl gap-2">
            <Input
              placeholder="Search..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1"
            />
            <Button>
              <SendHorizonal className="mr-2 h-4 w-4" />
              Send
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
