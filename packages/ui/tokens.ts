/**
 * notesOver design tokens — single source of truth for web, mobile and manim_kit.
 * See UI_GUIDELINES.md.
 */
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
export const radius = { input: 8, chip: 8, card: 14, sheet: 20, full: 9999 } as const;
export const motion = {
  micro: 120,
  standard: 200,
  page: 320,
  easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
} as const;

export type AccentName = keyof typeof colors.dark.accent;
