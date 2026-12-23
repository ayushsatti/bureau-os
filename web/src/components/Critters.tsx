// The staff: Bureau's own odd, tactile characters. Pure SVG, drawn for this product.
// Stampy (a rubber stamp with one eye), Clip (a paperclip worm), Blot (an ink drop with a pen)
// and Tack (a push-pin that stands guard). They are decoration only, so screen readers skip them.
import { useId as useReactId, type CSSProperties, type ReactElement } from "react";

type Kind = "stampy" | "clip" | "blot" | "tack";
type Props = { kind: Kind; size?: number; className?: string; style?: CSSProperties; motion?: "bob" | "wobble" | "none" };

const useId = (p: string) => p + useReactId().replace(/[^a-zA-Z0-9]/g, "");

function Stampy() {
  const g = useId("st");
  return (
    <svg viewBox="0 0 120 140" aria-hidden="true">
      <defs>
        <radialGradient id={`${g}k`} cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#f4ffb8" /><stop offset=".45" stopColor="#d9ff43" /><stop offset="1" stopColor="#9fbf12" /></radialGradient>
        <linearGradient id={`${g}b`} x1="0" x2="1"><stop offset="0" stopColor="#2a2a2a" /><stop offset=".35" stopColor="#0a0a0a" /><stop offset="1" stopColor="#000" /></linearGradient>
      </defs>
      <ellipse cx="60" cy="134" rx="40" ry="5" fill="#0a0a0a" opacity=".12" />
      <path d="M44 120 l-6 12 h12 z M76 120 l-4 12 h12 z" fill="#0a0a0a" />
      <ellipse cx="60" cy="24" rx="20" ry="18" fill={`url(#${g}k)`} />
      <ellipse cx="53" cy="17" rx="6" ry="4" fill="#fff" opacity=".7" />
      <rect x="52" y="36" width="16" height="18" rx="6" fill="#1a1a1a" />
      <rect x="18" y="50" width="84" height="64" rx="22" fill={`url(#${g}b)`} />
      <rect x="22" y="104" width="76" height="14" rx="6" fill="#f54747" />
      <rect x="26" y="54" width="10" height="40" rx="5" fill="#fff" opacity=".1" />
      <g className="blink">
        <circle cx="64" cy="80" r="15" fill="#f5f4ef" />
        <circle cx="68" cy="82" r="7" fill="#0a0a0a" />
        <circle cx="70.5" cy="79" r="2.4" fill="#fff" />
      </g>
    </svg>
  );
}

function Clip() {
  const g = useId("cl");
  return (
    <svg viewBox="0 0 140 110" aria-hidden="true">
      <defs>
        <linearGradient id={`${g}w`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b8f4ff" /><stop offset=".5" stopColor="#66e6ff" /><stop offset="1" stopColor="#2fb6d6" /></linearGradient>
      </defs>
      <ellipse cx="70" cy="104" rx="50" ry="4" fill="#0a0a0a" opacity=".1" />
      <path d="M22 86 C 22 60, 50 60, 50 80 L 50 92 C 50 102, 70 102, 70 92 L 70 40 C 70 18, 110 18, 110 40 L 110 70" fill="none" stroke={`url(#${g}w)`} strokeWidth="13" strokeLinecap="round" />
      <path d="M26 82 C 28 68, 44 66, 46 78" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".6" />
      <g transform="translate(110 70)">
        <circle r="15" fill={`url(#${g}w)`} />
        <g className="blink">
          <circle cx="-5" cy="-2" r="5" fill="#f5f4ef" /><circle cx="6" cy="-2" r="5" fill="#f5f4ef" />
          <circle cx="-4" cy="-1" r="2.4" fill="#0a0a0a" /><circle cx="7" cy="-1" r="2.4" fill="#0a0a0a" />
        </g>
        <path d="M-4 7 q4 3 8 0" fill="none" stroke="#0a0a0a" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function Blot() {
  const g = useId("bl");
  return (
    <svg viewBox="0 0 120 130" aria-hidden="true">
      <defs>
        <radialGradient id={`${g}r`} cx="38%" cy="32%" r="75%"><stop offset="0" stopColor="#ffb3ad" /><stop offset=".4" stopColor="#f54747" /><stop offset="1" stopColor="#a61f1f" /></radialGradient>
      </defs>
      <ellipse cx="58" cy="124" rx="38" ry="5" fill="#0a0a0a" opacity=".12" />
      <path d="M60 10 C 76 36, 98 56, 98 82 C 98 104, 80 118, 58 118 C 36 118, 20 104, 20 82 C 20 58, 44 36, 60 10 Z" fill={`url(#${g}r)`} />
      <ellipse cx="44" cy="62" rx="7" ry="12" fill="#fff" opacity=".45" transform="rotate(20 44 62)" />
      <rect x="94" y="40" width="8" height="58" rx="3" fill="#0a0a0a" transform="rotate(18 98 69)" />
      <path d="M86 92 l7 -2" stroke="#0a0a0a" strokeWidth="6" strokeLinecap="round" />
      <path d="M90 96 l2 10" stroke="#d9ff43" strokeWidth="3" strokeLinecap="round" />
      <g className="blink">
        <circle cx="50" cy="84" r="6" fill="#0a0a0a" /><circle cx="70" cy="84" r="6" fill="#0a0a0a" />
        <circle cx="52" cy="82" r="2" fill="#fff" /><circle cx="72" cy="82" r="2" fill="#fff" />
      </g>
    </svg>
  );
}

function Tack() {
  const g = useId("tk");
  return (
    <svg viewBox="0 0 90 130" aria-hidden="true">
      <defs>
        <radialGradient id={`${g}y`} cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#fbfbb0" /><stop offset=".45" stopColor="#d7d72e" /><stop offset="1" stopColor="#8f8f12" /></radialGradient>
      </defs>
      <ellipse cx="45" cy="126" rx="18" ry="3" fill="#0a0a0a" opacity=".14" />
      <path d="M45 82 L45 124" stroke="#8e8e8a" strokeWidth="4" strokeLinecap="round" />
      <path d="M22 72 h46 l-6 12 h-34 z" fill="#0a0a0a" />
      <rect x="30" y="34" width="30" height="40" rx="10" fill={`url(#${g}y)`} />
      <ellipse cx="45" cy="28" rx="26" ry="18" fill={`url(#${g}y)`} />
      <ellipse cx="36" cy="21" rx="8" ry="4" fill="#fff" opacity=".6" />
      <g className="blink">
        <rect x="35" y="44" width="6" height="10" rx="3" fill="#0a0a0a" /><rect x="49" y="44" width="6" height="10" rx="3" fill="#0a0a0a" />
      </g>
    </svg>
  );
}

const ART: Record<Kind, () => ReactElement> = { stampy: Stampy, clip: Clip, blot: Blot, tack: Tack };

export function Critter({ kind, size = 72, className = "", style, motion = "bob" }: Props) {
  const Art = ART[kind];
  return (
    <span className={`critter ${motion === "none" ? "" : motion} ${className}`} style={{ width: size, ...style }} aria-hidden="true">
      <Art />
    </span>
  );
}

/** The big sculptural object for the sales site: an oversized stamp mid-press over a page marked done. */
export function HeroStamp({ size = 420 }: { size?: number }) {
  const g = useId("hs");
  return (
    <span className="critter" style={{ width: size, maxWidth: "100%" }} aria-hidden="true">
      <svg viewBox="0 0 420 400">
        <defs>
          <linearGradient id={`${g}p`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbfbf7" /><stop offset="1" stopColor="#e9e9e3" /></linearGradient>
          <radialGradient id={`${g}k`} cx="35%" cy="28%" r="75%"><stop offset="0" stopColor="#f6ffc4" /><stop offset=".4" stopColor="#d9ff43" /><stop offset="1" stopColor="#87a40a" /></radialGradient>
          <linearGradient id={`${g}b`} x1="0" x2="1"><stop offset="0" stopColor="#333" /><stop offset=".3" stopColor="#0a0a0a" /><stop offset="1" stopColor="#000" /></linearGradient>
        </defs>
        <g transform="rotate(-6 210 300)">
          <rect x="70" y="210" width="290" height="170" rx="18" fill={`url(#${g}p)`} />
          <rect x="96" y="238" width="140" height="10" rx="5" fill="#c9cac4" />
          <rect x="96" y="260" width="200" height="8" rx="4" fill="#dcdcd7" />
          <rect x="96" y="278" width="170" height="8" rx="4" fill="#dcdcd7" />
          <g transform="rotate(-10 250 330)">
            <rect x="176" y="300" width="150" height="56" rx="12" fill="none" stroke="#f54747" strokeWidth="6" opacity=".9" />
            <text x="251" y="341" textAnchor="middle" fontFamily="DM Sans Variable, DM Sans, sans-serif" fontWeight="700" fontSize="32" letterSpacing="4" fill="#f54747" opacity=".9">DONE</text>
          </g>
        </g>
        <g className="bob slow">
          <ellipse cx="236" cy="62" rx="56" ry="50" fill={`url(#${g}k)`} />
          <ellipse cx="216" cy="44" rx="18" ry="10" fill="#fff" opacity=".7" />
          <rect x="214" y="98" width="44" height="40" rx="14" fill="#1a1a1a" />
          <rect x="140" y="128" width="192" height="104" rx="34" fill={`url(#${g}b)`} />
          <rect x="152" y="138" width="20" height="70" rx="10" fill="#fff" opacity=".1" />
          <rect x="150" y="214" width="172" height="22" rx="9" fill="#f54747" />
          <g className="blink">
            <circle cx="250" cy="180" r="28" fill="#f5f4ef" />
            <circle cx="258" cy="184" r="13" fill="#0a0a0a" />
            <circle cx="263" cy="178" r="4.5" fill="#fff" />
          </g>
        </g>
      </svg>
    </span>
  );
}
