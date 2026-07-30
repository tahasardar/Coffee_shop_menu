/**
 * Brand marks for the social links.
 *
 * Lucide removed third-party logos from its set, so the menu was falling back
 * to generic stand-ins (an at-sign for Instagram, a ghost for Snapchat, a music
 * note for TikTok).
 *
 * These are drawn as strokes rather than solid logos on purpose: they sit in
 * the same list as the Lucide phone and mail icons, and a dense filled mark
 * next to a 2px stroke reads as heavier and muddier — especially at the 17px
 * these render at. Matching stroke weight keeps the row visually even.
 */
type BrandIconProps = {
  size?: number;
  className?: string;
};

function strokeProps({ size = 18, className }: BrandIconProps) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
    focusable: "false" as const,
    ...(className ? { className } : {}),
  };
}

export function InstagramIcon(props: BrandIconProps) {
  return (
    <svg {...strokeProps(props)}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.4" />
      <circle cx="12" cy="12" r="4.1" />
      <circle cx="17.4" cy="6.6" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SnapchatIcon(props: BrandIconProps) {
  return (
    <svg {...strokeProps(props)}>
      <path d="M12 3.1c2.5 0 4.2 1.8 4.2 4.3 0 .8-.05 1.6-.08 2.1.5.18 1 .1 1.5-.1.55-.2 1.05.5.5.92-.42.33-1.15.5-1.55.78-.3.22-.22.66.05 1.14a6.8 6.8 0 0 0 3.05 2.62c.3.12.28.5 0 .6-.76.28-1.6.36-1.85.63-.2.2-.12.6-.35.78-.22.18-.7 0-1.27 0-.85 0-1.5.2-2.15.65-.6.4-1.15.87-1.95.87s-1.35-.47-1.95-.87c-.65-.45-1.3-.65-2.15-.65-.57 0-1.05.18-1.27 0-.23-.18-.15-.58-.35-.78-.25-.27-1.09-.35-1.85-.63-.28-.1-.3-.48 0-.6a6.8 6.8 0 0 0 3.05-2.62c.27-.48.35-.92.05-1.14-.4-.28-1.13-.45-1.55-.78-.55-.42-.05-1.12.5-.92.5.2 1 .28 1.5.1-.03-.5-.08-1.3-.08-2.1 0-2.5 1.7-4.3 4.2-4.3Z" />
    </svg>
  );
}

export function TikTokIcon(props: BrandIconProps) {
  return (
    <svg {...strokeProps(props)}>
      <path d="M15.4 3.2v11.9a5.1 5.1 0 1 1-5.1-5.1c.33 0 .65.03.96.1" />
      <path d="M15.4 3.2a5.2 5.2 0 0 0 4.6 4.6" />
    </svg>
  );
}

export function FacebookIcon(props: BrandIconProps) {
  return (
    <svg {...strokeProps(props)}>
      <path d="M15.6 4.6h-2a3.2 3.2 0 0 0-3.2 3.2v2.6H8.2" />
      <path d="M10.4 10.4V21" />
      <path d="M8.2 14.2h6.6" />
    </svg>
  );
}
