# khoai-me

A static, bilingual portfolio with an interactive knowledge graph and a list view. Built with Next.js App Router, TypeScript, Tailwind CSS, and Canvas.

## Run locally

```bash
pnpm install
pnpm dev
```

`npm run build` generates the fully static site in `out/`. Deploy that directory to any static host. No server or database is required.

## Edit the portfolio

- Update the profile and milestones in `src/shared/data/profile.json`.
- Replace the illustrative concepts in `src/shared/data/projects.json` with your projects. Keep both `vi` and `en` values for localized fields. Tags automatically become shared technology nodes; project links appear in the inspector.
- Node IDs should remain unique and URL friendly. A link such as `?node=khoai-me&lang=en` opens a selected node in English. Add `&view=list` for the list view.

The graph, filters, inspector, and list view all read from the same static data. The `interface-lab` and `field-notes` entries are illustrative concepts, not claims of completed work.
