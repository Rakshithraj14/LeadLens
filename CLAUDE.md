# LeadLens project rules

## Git workflow
- `main` holds only the initial project setup. Never commit feature work to `main`.
- All work happens on `dev`. Commit after every meaningful step (setup, each feature, each fix), not one big commit at the end.
- Push `dev` to `origin` after committing.
- Small, clear commit messages that say what the step did.
- No AI attribution: never add `Co-Authored-By` lines or "Generated with Claude" to commits or PRs.

## UI/UX
- Before building or changing any UI, load the relevant design skills (frontend-design / design-taste-frontend, impeccable, ux-designer) and follow them.
- Stack for the web app: React + TypeScript + Vite (PWA), Tailwind v4, Motion (`motion/react`), Phosphor icons, Zod.
- Mobile-first (Android Chrome is the main target; no iOS). Must work one-handed at a busy trade-show booth: big tap targets, fast capture, clear offline/queued/sent states.
- Light and dark mode via CSS variables, reduced-motion support, accessible contrast and labels.
- Take real screenshots (mobile, desktop, dark mode) and check them before calling UI work done.

## Plan
- `roadmap.md` is the plan (kept local, git-ignored).
