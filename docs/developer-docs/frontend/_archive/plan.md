# Basic Svelte + shadcn-svelte Project Plan

## Project Overview
Create a minimal frontend-only Svelte project with shadcn-svelte UI components showing a simple "Hello World" page.

## Goals
- Simple, boilerplate setup
- Frontend-only application (no SSR, no backend)
- One page application
- Uses shadcn-svelte components only (no custom components)
- Compilable and runnable

## Implementation Steps

### 1. Project Initialization
- Create new Svelte project with Vite
- Use TypeScript template
- Install necessary dependencies

### 2. shadcn-svelte Setup
- Install and initialize shadcn-svelte
- Configure tailwindcss (required by shadcn-svelte)
- Set up the default theme

### 3. Create Hello World Page
- Single App.svelte file as entry point
- Use shadcn-svelte Card component to display "Hello World"
- Possibly add a Button component for interactivity
- Keep it minimal

### 4. Configuration
- Ensure TypeScript is configured
- Set up Tailwind config for shadcn-svelte
- Configure Vite for Svelte

### 5. Verify Build
- Run dev server to test
- Run build command to ensure compilation works

## File Structure (Expected)
```
/
├── src/
│   ├── App.svelte (main hello world component)
│   ├── main.ts (entry point)
│   └── app.css (tailwind imports)
├── public/
├── index.html
├── vite.config.ts
├── tailwind.config.js
├── package.json
└── tsconfig.json
```

## Technologies
- Svelte (latest)
- Vite
- TypeScript
- shadcn-svelte
- TailwindCSS

## Minimal Feature Set
- Display "Hello World" text
- Use 1-2 shadcn components (Card, Button)
- No routing
- No complex state management
- No API calls or data fetching
- Pure frontend only
