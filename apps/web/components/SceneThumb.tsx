/** Scene thumbnail: just the scene number, in the app's normal font. */
export function SceneThumb({ idx }: { idx: number }) {
  return <span className="text-4xl font-semibold text-fg2" aria-hidden>{idx + 1}</span>;
}
