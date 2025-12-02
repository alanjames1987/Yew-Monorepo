'use client';

import { useState } from 'react';
import Link from 'next/link';

import { Search, Plus, Settings, ChevronRight } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export default function IntegrationPage() {
  const [searchQuery, setSearchQuery] = useState('');

  // Mock data - will be replaced with API call
  const [integrations, setIntegrations] = useState([
    {
      domain: 'gmail',
      name: 'Gmail',
      description: 'Connect your Gmail account to sync emails',
      version: '1.0.0',
      author: 'Alan James',
      installed: true,
    },
    {
      domain: 'google_drive',
      name: 'Google Drive',
      description: 'Access and manage your Google Drive files',
      version: '1.2.0',
      author: 'Alan James',
      installed: false,
    },
    {
      domain: 'slack',
      name: 'Slack',
      description: 'Send and receive messages from Slack workspaces',
      version: '2.0.1',
      author: 'Alan James',
      installed: true,
    },
    {
      domain: 'github',
      name: 'GitHub',
      description: 'Manage repositories, issues, and pull requests',
      version: '1.5.0',
      author: 'Alan James',
      installed: false,
    },
    {
      domain: 'notion',
      name: 'Notion',
      description: 'Integrate with your Notion workspace and databases',
      version: '1.1.0',
      author: 'Alan James',
      installed: true,
    },
    {
      domain: 'trello',
      name: 'Trello',
      description: 'Manage your Trello boards and cards',
      version: '1.3.0',
      author: 'Alan James',
      installed: false,
    },
  ]);

  const filteredIntegrations = integrations.filter(
    (integration) =>
      integration.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      integration.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      integration.domain.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const onIntegrationClick = (domain: string) => {
    // Will navigate to integration detail page
    console.log(`Opening integration: ${domain}`);
  };

  const onInstallClick = (domain: string, e: React.MouseEvent) => {
    e.stopPropagation();
    console.log(`Installing integration: ${domain}`);
  };

  const onConfigureClick = (domain: string, e: React.MouseEvent) => {
    e.stopPropagation();
    console.log(`Configuring integration: ${domain}`);
  };

  return (
    <main className="container mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-4xl font-bold">Integrations</h1>
        <p className="mt-2">
          Connect and manage your integrations
        </p>
      </div>

      {/* Search Bar */}
      <div className="mb-8">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
          <Input
            placeholder="Search integrations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
      </div>

      {/* Stats */}
      <div className="mb-6 flex gap-4 text-sm">
        <span>
          {filteredIntegrations.length} integration
          {filteredIntegrations.length !== 1 ? 's' : ''} available
        </span>
        <span>•</span>
        <span>
          {integrations.filter((i) => i.installed).length} installed
        </span>
      </div>

      {/* Integration Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filteredIntegrations.map((integration) => (
          <Link
            key={integration.domain}
            href={`/integration/${integration.domain}`}
          >
            <Card className="h-full cursor-pointer transition-all hover:shadow-md">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    {/* Icon - will be replaced with actual image from API */}
                    <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
                      <span className="text-xl font-bold text-primary">
                        {integration.name.charAt(0)}
                      </span>
                    </div>
                    <div>
                      <CardTitle className="text-lg">
                        {integration.name}
                      </CardTitle>
                      {integration.installed && (
                        <Badge variant="secondary" className="mt-1 text-xs">
                          Installed
                        </Badge>
                      )}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent>
                <CardDescription className="line-clamp-2">
                  {integration.description}
                </CardDescription>
                <div className="mt-4 flex items-center gap-2 text-xs">
                  <span>v{integration.version}</span>
                  <span>•</span>
                  <span>{integration.author}</span>
                </div>
              </CardContent>
              <CardFooter>
                {integration.installed ? (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={(e) => onConfigureClick(integration.domain, e)}
                  >
                    <Settings className="mr-2 h-4 w-4" />
                    Configure
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    onClick={(e) => onInstallClick(integration.domain, e)}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Install
                  </Button>
                )}
              </CardFooter>
            </Card>
          </Link>
        ))}
      </div>

      {/* Empty State */}
      {filteredIntegrations.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="rounded-full bg-muted p-6">
            <Search className="h-12 w-12" />
          </div>
          <h3 className="mt-4 text-lg font-semibold">
            No integrations found
          </h3>
          <p className="mt-2 text-sm">
            Try adjusting your search query
          </p>
        </div>
      )}
    </main>
  );
}