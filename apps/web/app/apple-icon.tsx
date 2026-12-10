import { ImageResponse } from "next/og";

// iOS home-screen icon: the Spark mark on cobalt (iOS rounds the corners itself, so the square is full-bleed).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#2f6b2f" }}>
        <svg width="120" height="120" viewBox="0 0 64 64">
          <g stroke="#ffffff" strokeWidth="8" strokeLinecap="round" fill="none">
            <path d="M14 14L24 24" /><path d="M40 40L50 50" /><path d="M50 14L40 24" /><path d="M24 40L14 50" />
          </g>
          <path d="M32 18C33.6 28 36 30.4 46 32C36 33.6 33.6 36 32 46C30.4 36 28 33.6 18 32C28 30.4 30.4 28 32 18Z" fill="#c8eb8a" />
        </svg>
      </div>
    ),
    size,
  );
}
