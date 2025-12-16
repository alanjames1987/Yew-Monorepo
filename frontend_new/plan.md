# Yew Search Frontend Migration Plan

This document outlines the plan to migrate from Next.js to Svelte 5.

## Overview

The migration is divided into 4 main phases:

1. **Routing & Page Skeletons** - Set up all routes with basic H1 placeholders
2. **UI Implementation** - Build out the visual design for each page
3. **Backend Integration** - Connect pages to the backend API
4. **Docker & Deployment** - Containerize and configure for production

---

## Phase 1: Routing & Page Skeletons

**Goal:** Establish all routes and create skeleton pages that render only an H1 tag. This validates the routing structure before adding complexity.

### Tasks

- [ ] **1.1** Set up svelte-spa-router in `src/App.svelte`
  - [ ] Install svelte-spa-router if not already installed
  - [ ] Configure route definitions
  - [ ] Add basic route transition handling

- [ ] **1.2** Create skeleton page components in `src/routes/`
  - [ ] `src/routes/login.svelte` - Login page (`#/login`)
  - [ ] `src/routes/home.svelte` - Search input page (`#/` or `#/home`)
  - [ ] `src/routes/search.svelte` - Search results page (`#/search`)
  - [ ] `src/routes/user-integration.svelte` - Integrations list (`#/user-integration`)
  - [ ] `src/routes/user-integration-detail.svelte` - Single integration view (`#/user-integration/:id`)
  - [ ] `src/routes/user.svelte` - User profile page (`#/user`)

- [ ] **1.3** Test navigation between all pages
  - [ ] Verify all routes render correctly
  - [ ] Verify browser back/forward buttons work
  - [ ] Verify direct URL access works (e.g., `#/login`)

**Milestone:** All routes accessible and rendering placeholder content.

---

## Phase 2: UI Implementation

**Goal:** Build out the visual design for each page using Tailwind CSS and shadcn-svelte components. Pages should look complete but have no backend integration.

### Tasks

#### 2.1 Global Layout & Components

- [ ] **2.1.1** Create shared layout components
  - [ ] `src/lib/components/Navbar.svelte` - Top navigation bar
  - [ ] `src/lib/components/Sidebar.svelte` - Optional sidebar navigation
  - [ ] `src/lib/components/Footer.svelte` - Optional footer

- [ ] **2.1.2** Add shadcn-svelte components as needed
  - [ ] Install any missing shadcn components (button, card, input, etc.)
  - [ ] Configure component variants in `components.json`

#### 2.2 Page-by-Page UI Implementation

Build out each page in this order (simpler to more complex):

- [ ] **2.2.1** Login Page (`login.svelte`)
  - [ ] Email input field
  - [ ] Password input field
  - [ ] "Login" button
  - [ ] "Register" link
  - [ ] Basic validation UI (no logic yet)
  - [ ] Error message placeholder

- [ ] **2.2.2** User Profile Page (`user.svelte`)
  - [ ] Display user name (mock data)
  - [ ] Form to edit name
  - [ ] Save button
  - [ ] Success/error message placeholders

- [ ] **2.2.3** Home/Search Input Page (`home.svelte`)
  - [ ] Large centered search input
  - [ ] Search button
  - [ ] Optional: recent searches placeholder
  - [ ] Optional: quick links to integrations

- [ ] **2.2.4** Search Results Page (`search.svelte`)
  - [ ] Search input (persists query)
  - [ ] Results list (using mock data)
  - [ ] Result card design (title, snippet, source, date)
  - [ ] Pagination controls
  - [ ] Loading state placeholder
  - [ ] Empty state ("No results found")

- [ ] **2.2.5** Integrations List Page (`user-integration.svelte`)
  - [ ] List of integrations (using mock data)
  - [ ] Integration card design (name, status, last sync)
  - [ ] "Add Integration" button
  - [ ] Empty state ("No integrations connected")

- [ ] **2.2.6** Integration Detail Page (`user-integration-detail.svelte`)
  - [ ] Integration name and icon
  - [ ] Status indicator (active/paused)
  - [ ] Last sync timestamp
  - [ ] "Pause" button
  - [ ] "Delete" button
  - [ ] Confirmation modal placeholder

#### 2.3 Responsive Design

- [ ] **2.3.1** Test all pages on mobile viewport
- [ ] **2.3.2** Test all pages on tablet viewport
- [ ] **2.3.3** Test all pages on desktop viewport
- [ ] **2.3.4** Fix any layout issues

**Milestone:** All pages have complete, responsive UI designs with mock/hardcoded data.

---

## Phase 3: Backend Integration

**Goal:** Connect the frontend to the backend API. Implement authentication, API client, and data fetching for each page.

### Tasks

#### 3.1 API Client Setup

- [ ] **3.1.1** Create API client utility
  - [ ] `src/lib/api/client.ts` - Base fetch wrapper
  - [ ] Handle JSON requests/responses
  - [ ] Handle errors (network, 4xx, 5xx)
  - [ ] Include credentials (cookies) in requests

- [ ] **3.1.2** Define API endpoints
  - [ ] `src/lib/api/endpoints.ts` - Centralized endpoint definitions
  - [ ] Auth endpoints (`/v1/auth/login`, `/v1/auth/logout`)
  - [ ] User endpoints (`/v1/user/profile`)
  - [ ] Integration endpoints (`/v1/user-integration`)
  - [ ] Search endpoints (`/v1/search`)

- [ ] **3.1.3** Create TypeScript types for API responses
  - [ ] `src/lib/types/api.ts` - Response DTOs matching backend
  - [ ] User types
  - [ ] Integration types
  - [ ] Search result types

#### 3.2 Authentication

- [ ] **3.2.1** Create auth store (Svelte store for auth state)
  - [ ] `src/lib/stores/auth.ts`
  - [ ] Track logged-in user
  - [ ] Track loading state
  - [ ] Login function
  - [ ] Logout function

- [ ] **3.2.2** Implement login page logic
  - [ ] Connect form to API
  - [ ] Handle successful login (redirect to home)
  - [ ] Handle errors (show error message)
  - [ ] Store user data in auth store

- [ ] **3.2.3** Implement logout functionality
  - [ ] Add logout button to navbar
  - [ ] Clear auth state
  - [ ] Redirect to login

- [ ] **3.2.4** Add route guards
  - [ ] Redirect to login if not authenticated
  - [ ] Check auth status on app load

#### 3.3 Page-by-Page Backend Integration

- [ ] **3.3.1** User Profile Page
  - [ ] Fetch user data from `/v1/user/profile`
  - [ ] Display real user data
  - [ ] Implement name update functionality
  - [ ] Handle success/error states

- [ ] **3.3.2** Integrations List Page
  - [ ] Fetch integrations from `/v1/user-integration`
  - [ ] Display real integration data
  - [ ] Implement "Add Integration" flow (OAuth redirect)
  - [ ] Handle loading/error states

- [ ] **3.3.3** Integration Detail Page
  - [ ] Fetch single integration data
  - [ ] Implement pause/resume functionality
  - [ ] Implement delete functionality with confirmation
  - [ ] Handle loading/error states

- [ ] **3.3.4** Search Results Page
  - [ ] Implement search query submission
  - [ ] Fetch results from `/v1/search?q=...`
  - [ ] Display real search results
  - [ ] Implement pagination
  - [ ] Handle loading/error/empty states

- [ ] **3.3.5** Home/Search Input Page
  - [ ] Implement search submission
  - [ ] Navigate to search results page with query

#### 3.4 Environment Configuration

- [ ] **3.4.1** Create environment variable handling
  - [ ] Define `VITE_API_BASE_URL` in `.env`
  - [ ] Use in API client
  - [ ] Document required environment variables

**Milestone:** All pages connected to backend API with full functionality.

---

## Phase 4: Docker & Deployment

**Goal:** Containerize the application and make it production-ready with configurable environment variables.

### Tasks

#### 4.1 Docker Setup

- [ ] **4.1.1** Review/update `Dockerfile`
  - [ ] Multi-stage build (Node.js build → nginx serve)
  - [ ] Optimize image size
  - [ ] Copy built files to nginx
  - [ ] Verify nginx configuration

- [ ] **4.1.2** Review/update `nginx.conf`
  - [ ] Serve static files
  - [ ] Handle hash routing (all routes → index.html)
  - [ ] Configure gzip compression
  - [ ] Add security headers

- [ ] **4.1.3** Review/update `docker-compose.yml`
  - [ ] Configure environment variables
  - [ ] Set up port mapping
  - [ ] Add volume mounts if needed

#### 4.2 Environment Variables

- [ ] **4.2.1** Define all required environment variables
  - [ ] `VITE_API_BASE_URL` - Backend API URL
  - [ ] `VITE_LOGGING_ENABLED` - Enable/disable frontend logging
  - [ ] `VITE_LOKI_URL` - Loki endpoint (if frontend logging implemented)
  - [ ] Document all variables in README

- [ ] **4.2.2** Implement build-time environment variable injection
  - [ ] Use Vite's `import.meta.env` for variables
  - [ ] Create `.env.example` file
  - [ ] Update build process to use environment variables

- [ ] **4.2.3** Implement runtime environment variable injection (for Docker)
  - [ ] Create `env.js` generation script
  - [ ] Inject into index.html
  - [ ] OR use build-time variables with Docker build args

#### 4.3 Testing & Documentation

- [ ] **4.3.1** Test Docker build locally
  - [ ] Build Docker image: `docker build -t yew-frontend .`
  - [ ] Run container: `docker-compose up`
  - [ ] Verify app works on `http://localhost:8080`

- [ ] **4.3.2** Test with different environment configurations
  - [ ] Test with different `VITE_API_BASE_URL` values
  - [ ] Test with backend running locally
  - [ ] Test with backend running in Docker

- [ ] **4.3.3** Update documentation
  - [ ] Update README with setup instructions
  - [ ] Document environment variables
  - [ ] Document Docker commands
  - [ ] Document development workflow

**Milestone:** Application fully containerized and deployable with configurable environment variables.

---

## Phase 5: Polish & Final Testing (Optional)

**Goal:** Final refinements and comprehensive testing.

### Tasks

- [ ] **5.1** Add loading states and transitions
- [ ] **5.2** Add error boundaries
- [ ] **5.3** Implement dark mode (optional)
- [ ] **5.4** Add keyboard shortcuts (optional)
- [ ] **5.5** Accessibility audit
- [ ] **5.6** Performance optimization
  - [ ] Lazy load routes
  - [ ] Optimize bundle size
  - [ ] Add service worker (optional)

---

## Success Criteria

The migration is complete when:

- ✅ All routes defined in `docs/docs/frontend/routes.md` are implemented
- ✅ All pages have complete UI matching the design requirements
- ✅ All pages successfully communicate with the backend API
- ✅ Authentication flow works end-to-end
- ✅ Application runs in Docker with configurable environment variables
- ✅ Application can connect to backend running in a different container/server
- ✅ All documentation is updated

---

## Notes

- Work on one phase at a time
- Complete all tasks in a phase before moving to the next
- Test thoroughly after each phase
- Keep commits small and focused
- Update this plan as requirements change
