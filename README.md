# notesOver

Web app (milestone 4 in ARCHITECTURE.md), built to UI_GUIDELINES.md.

```
npm install
npm run dev      # http://localhost:3000
```

- `packages/ui/tokens.ts`: design tokens (dark and light)
- `apps/web`: Next.js App Router + Tailwind v4 + KaTeX + Lucide
- `apps/web/lib/store.ts`: client-side mock of the API (§6), saved to localStorage. Each function maps to one endpoint, so it can be swapped for real calls once FastAPI exists.
