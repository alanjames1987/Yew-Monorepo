# Getting Started with Yew Search Frontend

Quick guide to get the frontend running locally.

## Prerequisites

- Node.js 18+ (check with `node --version`)
- npm or pnpm

## Installation

```bash
# Navigate to frontend directory
cd frontend

# Install dependencies
npm install
```

## Configuration

Create a `.env` file or set environment variables:

```bash
VITE_BACKEND_URL=http://localhost:3000
```

## Running Development Server

```bash
npm run dev
```

The app will be available at `http://localhost:5173`

## Building for Production

```bash
npm run build
```

Build output goes to `dist/` directory.

## Project Structure

```
frontend/
├── src/
│   ├── routes/           # Page components (search.svelte, user-integration.svelte)
│   ├── lib/
│   │   ├── components/   # Reusable components (Sidebar.svelte, ui/)
│   │   ├── stores/       # Global state (theme.ts)
│   │   └── config.ts     # Backend URL configuration
│   ├── App.svelte        # Root component with routing
│   └── main.ts           # Entry point
├── public/               # Static assets
└── vite.config.ts        # Build configuration
```

## Key Concepts

- **Svelte 5 Runes**: Uses `$state()`, `$props()`, `$derived()`, `$effect()`
- **Hash-based Routing**: All routes use `#/` prefix (e.g., `/#/search`)
- **Self-contained Pages**: Most pages are single `.svelte` files with script/markup/style
- **Cookie Auth**: Backend uses cookie-based sessions (`credentials: 'include'`)

## Next Steps

- Read [Standards](./standards.md) for coding conventions
- Read [API Integration](./api-integration.md) for backend communication
- Read [Component Library](./component-library.md) for available UI components
- Read [Building a Page](./building-a-page.md) for step-by-step tutorial

## Common Commands

```bash
npm run dev          # Start dev server
npm run build        # Build for production
npm run preview      # Preview production build locally
npm run check        # TypeScript type checking
```

## Troubleshooting

**Port already in use**: Change port in `vite.config.ts` or kill process on port 5173

**Module not found**: Run `npm install` again

**API errors**: Check `VITE_BACKEND_URL` points to running backend (default: `http://localhost:3000`)
