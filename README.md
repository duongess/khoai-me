# khoai-me

A static, bilingual portfolio with an interactive knowledge graph and a list view. Built with Next.js App Router, TypeScript, Tailwind CSS, and Canvas.

## Run locally

```bash
pnpm install
pnpm dev
```

`pnpm build` generates the fully static site in `out/`. Deploy that directory to any static host. No server or database is required.

## Edit the portfolio

- Update the profile and milestones in `src/shared/data/profile.json`.
- Replace the illustrative concepts in `src/shared/data/projects.json` with your projects. Keep both `vi` and `en` values for localized fields. Tags automatically become shared technology nodes; project links appear in the inspector.
- Node IDs should remain unique and URL friendly. A link such as `?node=khoai-me&lang=en` opens a selected node in English. Add `&view=list` for the list view.

The graph, filters, inspector, and list view all read from the same static data. The `interface-lab` and `field-notes` entries are illustrative concepts, not claims of completed work.

## Release & Deployment Workflow

Pull requests and ordinary commits to `main` run GitHub Actions quality checks only: data validation, ESLint, TypeScript, and the static export build. Vercel Git Integration skips its build for those commits through the project's Ignored Build Step.

To release to [duongess.id.vn](https://duongess.id.vn), bump the `version` field in `package.json` (for example, `pnpm version patch --no-git-tag-version`) and push the change to `main`. Vercel builds and deploys that commit automatically. After the GitHub CI job passes, GitHub Actions creates a `v<version>` release with generated notes.

Connect this repository to a Vercel project, set `main` as its production branch, and attach `duongess.id.vn` as its custom domain. In the Vercel project's **Settings → Build and Deployment → Ignored Build Step**, enable automatic exposure of system environment variables and use this command:

```bash
[[ "$VERCEL_GIT_COMMIT_REF" == "main" ]] && git diff HEAD^ HEAD -- package.json | grep -q '"version"' && exit 1 || exit 0
```

Vercel interprets exit code `1` as build and deploy, and `0` as skip. The command checks the changed version line in the latest commit on `main`; a version bump should therefore be part of that commit.
