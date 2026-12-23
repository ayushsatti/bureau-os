import type { SVGProps } from "react";

const base = (d: string | string[], props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    {(Array.isArray(d) ? d : [d]).map((p, i) => (
      <path key={i} d={p} />
    ))}
  </svg>
);
type P = SVGProps<SVGSVGElement>;
export const I = {
  home: (p: P) => base(["M4 11.5 12 5l8 6.5", "M6 10v9h12v-9", "M10 19v-5h4v5"], p),
  team: (p: P) => base(["M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M2.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5", "M16 11a2.5 2.5 0 1 0 0-5", "M17 14c2.3.4 3.9 2.2 4.5 5"], p),
  question: (p: P) => base(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6", "M12 17h.01"], p),
  work: (p: P) => base(["M4 7h16v12H4z", "M9 7V5h6v2", "M4 12h16"], p),
  report: (p: P) => base(["M6 3h9l4 4v14H6z", "M14 3v5h5", "M9 17v-3", "M12 17v-6", "M15 17v-4"], p),
  clients: (p: P) => base(["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M4 21c1-4 4-6 8-6s7 2 8 6"], p),
  money: (p: P) => base(["M3 7h18v10H3z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M6 10v4", "M18 10v4"], p),
  inbox: (p: P) => base(["M4 13l2-8h12l2 8", "M4 13v6h16v-6", "M4 13h4l1 2h6l1-2h4"], p),
  content: (p: P) => base(["M4 5h16v14H4z", "M4 9h16", "M9 13h6", "M9 16h4"], p),
  book: (p: P) => base(["M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z", "M5 17a3 3 0 0 1 3-3h11"], p),
  check: (p: P) => base(["M5 12.5l4.5 4.5L19 7.5"], p),
  tasks: (p: P) => base(["M9 6h11", "M9 12h11", "M9 18h11", "M4 6l1 1 2-2", "M4 12l1 1 2-2", "M4 18l1 1 2-2"], p),
  spark: (p: P) => base(["M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z", "M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"], p),
  gauge: (p: P) => base(["M4 17a8 8 0 1 1 16 0", "M12 17l4-5", "M12 17h.01"], p),
  settings: (p: P) => base(["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"], p),
  send: (p: P) => base(["M5 12h13", "M13 6l6 6-6 6"], p),
  mic: (p: P) => base(["M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z", "M5 11a7 7 0 0 0 14 0", "M12 18v3"], p),
  plus: (p: P) => base(["M12 5v14", "M5 12h14"], p),
  x: (p: P) => base(["M6 6l12 12", "M18 6L6 18"], p),
  menu: (p: P) => base(["M4 7h16", "M4 12h16", "M4 17h16"], p),
  search: (p: P) => base(["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z", "M20 20l-4-4"], p),
  arrow: (p: P) => base(["M9 6l6 6-6 6"], p),
  back: (p: P) => base(["M15 6l-6 6 6 6"], p),
  sun: (p: P) => base(["M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M12 2v2", "M12 20v2", "M4.9 4.9l1.4 1.4", "M17.7 17.7l1.4 1.4", "M2 12h2", "M20 12h2", "M4.9 19.1l1.4-1.4", "M17.7 6.3l1.4-1.4"], p),
  moon: (p: P) => base(["M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"], p),
  logout: (p: P) => base(["M15 4h4v16h-4", "M10 8l-4 4 4 4", "M6 12h10"], p),
  bolt: (p: P) => base(["M13 3L5 14h6l-1 7 8-11h-6z"], p),
  clock: (p: P) => base(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 7v5l3 2"], p),
  link: (p: P) => base(["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"], p),
  copy: (p: P) => base(["M9 9h11v11H9z", "M5 15H4V4h11v1"], p),
  trash: (p: P) => base(["M4 7h16", "M10 11v6", "M14 11v6", "M6 7l1 13h10l1-13", "M9 7V4h6v3"], p),
  refresh: (p: P) => base(["M20 11a8 8 0 0 0-14.3-4.9L4 8", "M4 4v4h4", "M4 13a8 8 0 0 0 14.3 4.9L20 16", "M20 20v-4h-4"], p),
  stop: (p: P) => base(["M7 7h10v10H7z"], p),
  external: (p: P) => base(["M14 4h6v6", "M20 4l-9 9", "M18 14v6H4V6h6"], p),
  shield: (p: P) => base(["M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z", "M9 12l2 2 4-4"], p),
  code: (p: P) => base(["M8 8l-5 4 5 4", "M16 8l5 4-5 4", "M14 5l-4 14"], p),
  calendar: (p: P) => base(["M4 6h16v14H4z", "M4 10h16", "M8 3v4", "M16 3v4"], p),
  mail: (p: P) => base(["M4 6h16v12H4z", "M4 7l8 6 8-6"], p),
  edit: (p: P) => base(["M4 20h4L19 9l-4-4L4 16z", "M13 7l4 4"], p),
  grid: (p: P) => base(["M4 4h7v7H4z", "M13 4h7v7h-7z", "M4 13h7v7H4z", "M13 13h7v7h-7z"], p),
  list: (p: P) => base(["M8 6h12", "M8 12h12", "M8 18h12", "M4 6h.01", "M4 12h.01", "M4 18h.01"], p),
};
