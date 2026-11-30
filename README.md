# notesOver

Web app (milestone 4 in ARCHITECTURE.md), built to UI_GUIDELINES.md.

```
npm install
npm run dev      # http://localhost:3000
```

- `packages/ui/tokens.ts`: design tokens (dark and light)
- `apps/web`: Next.js App Router + Tailwind v4 + KaTeX + Lucide
- `apps/web/lib/store.ts`: client-side mock of the API (§6), saved to localStorage. Each function maps to one endpoint, so it can be swapped for real calls once FastAPI exists.

## Real video exports

On Linux, install `uv`, FFmpeg and FFprobe, Manim system dependencies
(including Cairo and Pango), a LaTeX installation with `dvisvgm`, and
Bubblewrap (`bwrap`). The host must allow Bubblewrap to create user and network
namespaces. Set `OPENROUTER_API_KEY` in the web app's environment.

From `services/worker`, run `uv sync`, then check the isolated renderer with
`uv run --no-sync python -c 'from render_sandbox import check_sandbox; check_sandbox()'`.
