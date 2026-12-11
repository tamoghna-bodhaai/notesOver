# xplAIn

## Design and branding: Sage

All UI work uses the **Sage** design system. Don't introduce new colours, fonts, radii or one-off component styles.

- Rules and tokens: `UI_GUIDELINES.md`. Code source of truth: `apps/web/app/globals.css` and `packages/ui/tokens.ts`, which must stay in step.
- Claude Design design system: **xplAIn Sage**, https://claude.ai/artifact/W8sjVzM9zq8iHqvjd8zdS9. Use it for any canvas, deck, mockup or other design artifact, and update it when a token changes in code.
- Reuse the signature components listed in `UI_GUIDELINES.md` §6a (Chapter vine, Leaf meter, Lesson garden, Student ticket, Narrator swatch, Present dock, Bloom toast, Sprout empty state, Marks weight) before inventing new patterns.
- One ink `cta` pill per screen; leaf green (`accent-blue`) for links, focus and selection; mint `chip` for labels; lime `marker` for the current place.
