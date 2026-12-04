/**
 * The No Bench logo: a "play" mark on an accent-gradient tile with speed lines (streaming + forward momentum),
 * followed by the brand name. The first word of the name is highlighted in the accent color.
 *
 * The mark is inline SVG, so it needs no image file and stays sharp at any size.
 * The same drawing is used as the browser-tab icon in client/index.html.
 */
import { BRAND } from '../config/brand';

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      {/* Tile: the lime-to-violet accent gradient, using the CSS variables from index.css. */}
      <defs>
        <linearGradient id="logo-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--accent)' }} />
          {/* Middle stop blended in oklch, like the CSS gradients, so the tile doesn't go gray in the middle */}
          <stop offset="0.5" style={{ stopColor: 'color-mix(in oklch, var(--accent), var(--accent-2))' }} />
          <stop offset="1" style={{ stopColor: 'var(--accent-2)' }} />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-gradient)" />
      {/* Speed lines + play triangle, in the dark "on accent" color */}
      <g style={{ fill: 'var(--on-accent)', stroke: 'var(--on-accent)' }}>
        <rect x="5" y="12" width="5" height="2.4" rx="1.2" strokeWidth="0" />
        <rect x="7" y="17.6" width="3" height="2.4" rx="1.2" strokeWidth="0" />
        <path d="M13 9.5 L24 16 L13 22.5 Z" strokeLinejoin="round" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

export default function Logo() {
  const [firstWord, ...rest] = BRAND.name.split(' ');
  return (
    <span className="logo-lockup">
      <LogoMark />
      <span className="logo-text">
        <span className="logo-highlight">{firstWord}</span> {rest.join(' ')}
      </span>
    </span>
  );
}
