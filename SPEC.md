# Project Specification: `khoai-me` (Interactive Knowledge Graph Portfolio)

## 1. Overview & Constraints
Build a high-performance, zero-backend personal portfolio and engineering notes web application (`duongess.id.vn`) designed as an **Interactive Knowledge Graph** (Node-based visualization) with a fallback **Classic List / CV View** for mobile devices and quick reading.

- **Framework:** Next.js (App Router) with TypeScript & Tailwind CSS.
- **Deployment Target:** 100% Static Site Generation (`output: 'export'`, `images: { unoptimized: true }`). Zero runtime backend or external database.
- **Data Source:** Pure static JSON files (`src/data/graph.json` and `src/shared/data/`) parsed at build/client time.
- **Bilingual Support (`vi` | `en`):** Lightweight client-side language toggle (`VI | EN`) without route duplication (`/vi`, `/en`). Localized fields in JSON use `{ "vi": "...", "en": "..." }`.

## 2. Core Functional Requirements
1. **Interactive Knowledge Graph (Default View):**
   - Renders a rooted tree of `root`, `category`, `branch`, and `leaf` nodes with parent-child edges.
   - Uses a deterministic angular-sector layout with fixed concentric rings. Node positions do not drift or store manual coordinates.
   - Supports pan, zoom, per-node avatars, hover action bubbles, and smooth camera focus. A collapsed branch expands on first click; a second click opens details.
2. **Node Inspector Drawer (Side Panel):**
   - Clicking a leaf or an already expanded node opens a right-hand drawer showing bilingual details, tags, and links without leaving the canvas.
3. **Graph Controls & Filtering:**
   - Search every node in the rooted tree, including collapsed descendants, and recalculate the deterministic layout on demand.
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
│   ├── knowledge-graph/        # Main fixed-position 2D Canvas tree widget (client-only dynamic import)
│   ├── tree-inspector/         # Detail drawer for the active tree node
│   ├── tree-list-view/         # Hierarchical list fallback
│   └── floating-controls/      # Centered search, recalculate, view, and language controls
│
├── features/                   # User interactions & state mutations
│   ├── node-search/            # Quick command/search input to locate & focus a node
│   ├── tree-editor/            # Development-only local tree authoring
│   └── url-state-sync/         # Sync selected node & view mode with URL query parameters
│
├── entities/                   # Core domain models, JSON loaders, and graph builders
│   ├── graph/
│   │   ├── model/types.ts      # PortfolioTreeNode and orbit action types
│   │   └── lib/computeRadialLayout.ts # Pure angular-sector layout
│   └── profile/
│       └── model/types.ts      # BilingualText, ProjectItem, ProfileInfo types
│
├── data/
│   └── graph.json              # Rooted bilingual portfolio tree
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
