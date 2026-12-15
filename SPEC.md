# Project Specification: `khoai-me` (Interactive Knowledge Graph Portfolio)

## 1. Overview & Constraints
Build a high-performance, zero-backend personal portfolio and engineering notes web application (`duongess.id.vn`) designed as an **Interactive Knowledge Graph** (Node-based visualization) with a fallback **Classic List / CV View** for mobile devices and quick reading.

- **Framework:** Next.js (App Router) with TypeScript & Tailwind CSS.
- **Deployment Target:** 100% Static Site Generation (`output: 'export'`, `images: { unoptimized: true }`). Zero runtime backend or external database.
- **Data Source:** Pure static JSON files (`src/shared/data/`) parsed at build/client time.
- **Bilingual Support (`vi` | `en`):** Lightweight client-side language toggle (`VI | EN`) without route duplication (`/vi`, `/en`). Localized fields in JSON use `{ "vi": "...", "en": "..." }`.

## 2. Core Functional Requirements
1. **Interactive Knowledge Graph (Default View):**
   - Renders nodes (`root` profile, `project`, `tech` stack, and optional `note`) and auto-generated edges (`root -> project`, `project -> tech`).
   - Supports pan, zoom, node dragging, hover neighbor highlighting, and smooth camera focus on click.
   - Stabilizes force simulation quickly (`cooldownTicks`) so text labels remain crisp and easy to click.
2. **Node Inspector Drawer (Side Panel):**
   - Clicking any node opens a non-intrusive right-hand drawer showing full details (bilingual summary, tech tags, GitHub/release links, related connected nodes) without leaving the graph canvas.
3. **Graph Controls & Filtering:**
   - Filter/highlight nodes by category (`all`, `project`, `tech`, `note`) or search by keyword.
   - Toggle button to switch seamlessly between **Graph View** and **Classic List/CV View**.
   - Language switcher (`VI` / `EN`) persisted in URL query param or `localStorage`.
4. **URL State Synchronization:**
   - Sync active node and language with URL query params (e.g., `?node=khoai-llm&lang=en`) so deep links open directly focused on that node.

## 3. Architecture: Lite Feature-Sliced Design (FSD)
Enforce strict unidirectional dependency flow: `app -> widgets -> features -> entities -> shared`.
Do NOT create a `src/pages` directory (Next.js App Router handles routing in `src/app`).

```text
src/
├── app/                        # Next.js App Router (routing, metadata, global styles, providers)
│   ├── layout.tsx
│   ├── page.tsx
│   └── globals.css
│
├── widgets/                    # Self-contained UI blocks composed from features & entities
│   ├── knowledge-graph/        # Main 2D Canvas force-directed graph widget (client-only dynamic import)
│   ├── node-inspector/         # Right-hand slide-over detail drawer for the active node
│   ├── classic-cv-view/        # Clean list/grid fallback view for mobile & recruiters
│   └── top-navbar/             # Floating header with brand, search, view toggle, and VI/EN switch
│
├── features/                   # User interactions & state mutations
│   ├── graph-filter/           # Filter/highlight nodes by group or tech tag
│   ├── node-search/            # Quick command/search input to locate & focus a node
│   ├── language-switch/        # Bilingual (VI/EN) state hook & toggle button
│   └── url-state-sync/         # Sync selected node & view mode with URL query parameters
│
├── entities/                   # Core domain models, JSON loaders, and graph builders
│   ├── graph/
│   │   ├── model/types.ts      # GraphNode, GraphEdge, GraphData types
│   │   └── lib/buildGraph.ts   # Pure function transforming raw JSON into nodes + auto-linked edges
│   └── profile/
│       └── model/types.ts      # BilingualText, ProjectItem, ProfileInfo types
│
└── shared/                     # Reusable primitives, static datasets, and constants
    ├── data/
    │   ├── profile.json        # Personal bio, social links, education/milestones (VI/EN)
    │   └── projects.json       # List of projects with tags, links, and VI/EN summaries
    ├── lib/
    │   └── i18n.ts             # Helper `t(bilingualObj, lang)` to resolve localized strings
    ├── config/
    │   └── theme.ts            # Node color palette, canvas styling constants
    └── ui/                     # Generic reusable UI primitives (Badge, Button, Drawer, Tag)