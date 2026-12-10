import type { SVGProps } from "react";

/**
 * Sprout icons: xplAIn's own glyphs. 24 grid, 1.75 round stroke, and one
 * leaf-green "seed" dot marking where the action lives. Props mirror
 * lucide-react (size, strokeWidth) so they drop in for lucide icons.
 */
export type SproutIconProps = Omit<SVGProps<SVGSVGElement>, "ref"> & { size?: number | string; strokeWidth?: number | string };
export type SproutIcon = (props: SproutIconProps) => React.JSX.Element;

const Seed = ({ cx, cy }: { cx: number; cy: number }) => <circle cx={cx} cy={cy} r={1.9} fill="var(--accent-blue)" stroke="none" />;

function make(name: string, body: React.ReactNode): SproutIcon {
  const Icon = ({ size = 24, strokeWidth = 1.75, ...rest }: SproutIconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>{body}</svg>
  );
  Icon.displayName = `Sprout${name}`;
  return Icon;
}

export const Generate = make("Generate", <><path d="M12 21c0-6 3-11 8-13-1 6-4 10-8 13Zm0 0c0-4-2-8-6-10 0 5 2 8 6 10Z" /><path d="M5 4.5v3M3.5 6h3" /><Seed cx={16} cy={12} /></>);
export const Lesson = make("Lesson", <><path d="M4 5.5c2.6-1 5.4-.6 8 1.2 2.6-1.8 5.4-2.2 8-1.2V18c-2.6-1-5.4-.6-8 1.2C9.4 17.4 6.6 17 4 18Z" /><path d="M12 6.7v12.5" /><Seed cx={16.5} cy={10} /></>);
export const HoldToRead = make("HoldToRead", <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /><Seed cx={12} cy={7} /></>);
export const ShareLink = make("ShareLink", <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /><Seed cx={19} cy={19} /></>);
