/**
 * xplAIn design tokens. See UI_GUIDELINES.md.
 *
 * - `app`: the web app's live theme. Mirrors the CSS variables in apps/web/app/globals.css
 *   (light is the default; dark via [data-theme="dark"]). Keep the two in step.
 * - `brand`: the Spark logo (apps/web/components/Logo.tsx, app/icon.svg).
 * - `colors`: the dark 3Blue1Brown-style palette used inside rendered videos (manim_kit).
 */
export const app = {
  light: {
    // "Sage": mist canvas, paper surface, leaf-green primary (kept under accent.blue), ink pill CTA, lime marker.
    bg: { canvas: "#EEF2EA", surface: "#F8FAF5", raised: "#E3E9DD" },
    border: { subtle: "#D5DDCE" },
    text: { primary: "#18201A", secondary: "#4A5A4C", muted: "#56655A" },
    accent: { blue: "#2F6B2F", yellow: "#8A6500", teal: "#1E7A46", red: "#C13A2E", purple: "#4A5A4C", green: "#3E7B27" },
    onAccent: "#FFFFFF",
    cta: "#1C211D",
    onCta: "#F8FAF5",
    chip: "#D9F0C8",
    onChip: "#24521F",
    marker: "#C8EB8A",
  },
  dark: {
    bg: { canvas: "#0F1115", surface: "#171A20", raised: "#20242C" },
    border: { subtle: "#2B3039" },
    text: { primary: "#ECEEF2", secondary: "#A0A7B3", muted: "#8A919D" },
    accent: { blue: "#7D93FF", yellow: "#FFD54F", teal: "#5CD0B3", red: "#FC6255", purple: "#B189F5", green: "#83C167" },
    onAccent: "#0F1115",
    // Dark keeps the earlier look: the CTA is the primary, chips are a primary tint (color-mix 16% in CSS).
    cta: "#7D93FF",
    onCta: "#0F1115",
    chip: "rgba(125, 147, 255, 0.16)",
    onChip: "#7D93FF",
    marker: "#5A4C00",
  },
} as const;

/** Spark logo: ink x + leaf-green spark/“AI” on light; app icon is a leaf-green tile, white x, lime spark. */
export const brand = {
  name: "xplAIn",
  font: "Geist",
  light: { mark: "#18201A", accent: "#2F6B2F" },
  dark: { mark: "#ECEEF2", accent: "#7D93FF" },
  icon: { tile: "#2F6B2F", mark: "#FFFFFF", spark: "#C8EB8A" },
} as const;

/** Video palette (manim_kit): dark canvas with luminous math accents. */
export const colors = {
  dark: {
    bg: { canvas: "#0E1116", surface: "#161B22", raised: "#1F2630" },
    border: { subtle: "#2A323D" },
    text: { primary: "#ECEFF4", secondary: "#9AA4B2", muted: "#6B7685" },
    accent: {
      blue: "#58C4DD",
      yellow: "#FFD54F",
      teal: "#5CD0B3",
      red: "#FC6255",
      purple: "#B189F5",
      green: "#83C167",
    },
  },
  light: {
    bg: { canvas: "#F7F8FA", surface: "#FFFFFF", raised: "#EEF1F5" },
    border: { subtle: "#D9DEE5" },
    text: { primary: "#11151B", secondary: "#4A5462", muted: "#6B7685" },
    accent: {
      blue: "#1E88A8",
      yellow: "#B98900",
      teal: "#1E8A6E",
      red: "#D23A2D",
      purple: "#7B4FD1",
      green: "#4E8A33",
    },
  },
} as const;

export const space = [4, 8, 12, 16, 24, 32, 48, 64] as const;
export const radius = { input: 8, button: 9999, chip: 9999, card: 20, sheet: 20, full: 9999 } as const;
export const motion = {
  micro: 120,
  standard: 200,
  page: 320,
  easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
} as const;

export type AccentName = keyof typeof colors.dark.accent;
