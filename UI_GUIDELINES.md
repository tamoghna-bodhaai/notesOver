# notesOver: Theme & UI Guidelines

The design guide for the Next.js web app and the Expo mobile app. Tokens live in `packages/ui/tokens.ts` and are the single source of truth for both platforms.

## 1. Design principles
1. **Feels like the videos.** The app should look like it belongs to the 3Blue1Brown-style explainers it produces: deep dark canvas, luminous math colors, calm motion.
2. **Content is the hero.** Notes, equations and videos take the space. The chrome stays quiet.
3. **One clear action per screen.** Upload, Record, Generate, Watch. Everything else is secondary.
4. **Show the machine thinking.** Generation takes minutes, so progress is visible, specific and reassuring, never a bare spinner.
5. **Voice is personal.** Recording screens are intimate, focused and free of distractions.

## 2. Color

### Core palette (dark-first; dark is the default theme)
| Token | Hex | Use |
|---|---|---|
| `bg.canvas` | `#0E1116` | App background (matches the video background) |
| `bg.surface` | `#161B22` | Cards, sheets |
| `bg.raised` | `#1F2630` | Inputs, hovered cards, modals |
| `border.subtle` | `#2A323D` | Dividers, card outlines |
| `text.primary` | `#ECEFF4` | Body and headings |
| `text.secondary` | `#9AA4B2` | Meta, hints |
| `text.muted` | `#6B7685` | Placeholders, disabled |

### Math accents (shared with `manim_kit` so app and video match)
| Token | Hex | Meaning |
|---|---|---|
| `accent.blue` | `#58C4DD` | **Primary**: buttons, links, focus, active state |
| `accent.yellow` | `#FFD54F` | Highlight, "key insight", the record button while active |
| `accent.teal` | `#5CD0B3` | Success, completed stages |
| `accent.red` | `#FC6255` | Errors, destructive actions, recording-live dot |
| `accent.purple` | `#B189F5` | Voice/clone features |
| `accent.green` | `#83C167` | Graph/simulation tags |

Rules:
- Use one accent per component. Never put blue and yellow side by side as equals.
- Primary button: `accent.blue` background with `#0E1116` text, which meets the 4.5:1 contrast minimum.
- Use accents on text only at 16px+ or semibold weight.
- **Light theme (optional):** canvas `#F7F8FA`, surface `#FFFFFF`, text `#11151B`, and darker accents (blue `#1E88A8`, yellow `#B98900`). Test every screen in both themes.

## 3. Typography
| Role | Font | Size / line-height | Weight |
|---|---|---|---|
| Display | **Inter Tight** (or Söhne) | 32/40 (mobile 28/36) | 600 |
| H1 | Inter Tight | 24/32 | 600 |
| H2 | Inter Tight | 20/28 | 600 |
| Body | **Inter** | 16/24 | 400 |
| Small | Inter | 14/20 | 400 |
| Caption | Inter | 12/16 | 500, +2% tracking |
| Math / prompt text | **CMU Serif / KaTeX** | 22/32 | 400 |
| Mono (IDs, code) | JetBrains Mono | 13/20 | 400 |

- Render all math with KaTeX on web and `react-native-math-view` on mobile.
- Push-to-talk **prompt sentences use the serif at 24–28px**, centered, max 60ch, so they're easy to read aloud.

## 4. Spacing, shape, elevation
- **Spacing scale (4pt):** 4, 8, 12, 16, 24, 32, 48, 64. Screen padding is 16 on mobile and 24–32 on web.
- **Radius:** 8 for inputs and chips, 14 for cards, 20 for sheets and modals, full for the PTT button and pills.
- **Elevation:** instead of heavy shadows, use surface color steps plus a 1px `border.subtle`. Glow (`0 0 24px accent/30%`) only for live states: recording, generating.
- **Grid:** web uses 12 columns with a 1200px max content width. The video player can go full-bleed.

## 5. Motion
- Durations: 120ms for micro (press), 200ms for standard, 320ms for page/sheet.
- Easing: `cubic-bezier(0.2, 0.8, 0.2, 1)`, a smooth ease-out like Manim's `smooth`.
- Signature moves: a *Write*-style stroke reveal on headings during onboarding, and equation morphs for stage transitions in the progress view. Use them sparingly.
- Respect `prefers-reduced-motion` and the OS reduce-motion setting by swapping to fades.

## 6. Key components

### Push-to-talk button (the signature component)
- 96px circle (mobile) or 80px (web), bottom-center, in the thumb zone.
- **Idle:** `bg.raised` with a mic icon in `accent.purple` and the label "Hold to read".
- **Pressed / recording:** scales to 1.08, fill `accent.yellow`, a red live dot, and a radial waveform ring driven by input level.
- **Released:** short check animation (teal) once the clip passes QC, or a red shake plus a specific reason ("Too quiet. Move closer.") if it fails.
- Haptics on press and release (mobile). Spacebar works as PTT on web.
- Minimum hold of 1s, so accidental taps show a hint instead of an error.

### Prompt card
- Large serif sentence. Words highlight in `accent.yellow` as the live STT matches them, giving karaoke-style feedback.
- Progress shown as "7 / 20", plus a thin progress bar. A per-sentence emotion tag (Curious, Excited, Calm) cues expressive reading.

### Upload dropzone
- Dashed `border.subtle` with a 14px radius that turns `accent.blue` on drag-over.
- Accepts PDF, images, DOCX and text. On mobile, there are also camera and files options.
- After upload, extracted problems appear as cards with a math preview and topic tags.

### Problem card
- Problem text (KaTeX preview, clamped to 3 lines), topic chips (colored by math accent), and a primary "Explain this" button.

### Generation progress
- A vertical stepper: Understanding → Planning scenes → Writing script → Voicing → Animating (scene 3/7) → Finalizing.
- Active step: blue glow and a live sub-status. Done: teal check. Failed and retrying: yellow, with "Fixing an animation…".
- Show the ETA and allow the user to leave ("We'll notify you").

### Video player
- 16:9, black letterbox, custom controls in `bg.surface` at 80% opacity, subtitles on by default (Inter 18px with a background box).
- Chapter markers are the scenes. "Regenerate this scene" sits in the overflow menu.

### Buttons
| Variant | Style |
|---|---|
| Primary | `accent.blue` fill, dark text, 48px tall (mobile) / 40px (web) |
| Secondary | `bg.raised` fill, `text.primary` |
| Ghost | Text only, `accent.blue` |
| Destructive | `accent.red` outline, filled red only to confirm |

## 7. Core screens & layout
1. **Onboarding:** 3 panels (Upload → Your voice → Watch it explained), each with a small looping Manim clip.
2. **Voice setup:** the prompt card is centered, PTT at the bottom, nothing else. There's a consent step first and a "Listen to your voice" preview at the end.
3. **Library (home):** tabs for Materials / Videos. On mobile, a floating "+ Upload". On web, a left sidebar for navigation.
4. **Material detail:** extracted problems list, each with "Explain this" and the options sheet (length: short/medium/deep; style: intuitive/rigorous).
5. **Generating:** the progress stepper with live scene thumbnails as they render.
6. **Watch:** player, transcript synced to playback below it, share/download.
7. **Settings:** voice (re-record, delete voice), theme, notifications, data and privacy.

Navigation: bottom tabs on mobile (Library, Upload, Voice, Settings). Collapsible sidebar on web.

## 8. Voice & tone (UI copy)
- Friendly, curious and concise, matching the narration style. "Let's see why this works," not "Processing request."
- Errors say what happened and what to do: "That clip was a bit noisy. Try somewhere quieter?"
- Sentence case everywhere. Use no exclamation marks except on genuine celebrations (your first video finishing).

## 9. Accessibility
- WCAG 2.2 AA: 4.5:1 for body text, 3:1 for large text and UI elements. Visible 2px `accent.blue` focus rings.
- Touch targets of at least 44×44pt.
- PTT has an alternative tap-to-start/tap-to-stop mode for motor accessibility.
- Captions on all videos. Transcripts available. Math has an aria-label (the LaTeX source in spoken form).
- Never use color alone for status: pair it with an icon and a label.

## 10. Iconography & imagery
- Lucide icons, 1.75px stroke, 20/24px sizes, `text.secondary` by default.
- Illustrations are minimal Manim-style line art: geometric curves, vectors, grids. No mascots or stock photos.
- Empty states use a short looping math animation (e.g. a sine wave drawing itself) plus one line of copy and a CTA.

## 11. Implementation notes
- Use **NativeWind (Tailwind) or Tamagui** in `packages/ui` so tokens compile for both RN and web. Expose them as CSS variables on web for theming.
- Export the accent palette to `services/worker/manim_kit/theme.py` from the same token JSON, so app and video colors never drift.
- Start with a Storybook (web) and Expo component gallery for the PTT button, prompt card, progress stepper and player.
