// Each club's main color, and for the darkest ones a second color for edges. Same values as TEAM_COLORS in
// backend/og_image.py (link previews); keep the two in step.
export const TEAM_COLORS = {
  ANA: ["#F47A38"], BOS: ["#FFB81C"], BUF: ["#003087", "#FFB81C"], CGY: ["#C8102E"],
  CAR: ["#CE1126"], CHI: ["#CF0A2C"], COL: ["#6F263D", "#236192"], CBJ: ["#002654", "#CE1126"],
  DAL: ["#006847"], DET: ["#CE1126"], EDM: ["#041E42", "#FF4C00"], FLA: ["#C8102E"],
  LAK: ["#111111", "#A2AAAD"], MIN: ["#154734", "#A6192E"], MTL: ["#AF1E2D"], NSH: ["#FFB81C"],
  NJD: ["#CE1126"], NYI: ["#00539B", "#F47D30"], NYR: ["#0038A8", "#CE1126"], OTT: ["#DA1A32"],
  PHI: ["#F74902"], PIT: ["#FCB514"], SJS: ["#006D75"], SEA: ["#001628", "#99D9D9"],
  STL: ["#002F87", "#FCB514"], TBL: ["#002868", "#FFFFFF"], TOR: ["#00205B", "#FFFFFF"], UTA: ["#6CACE4"],
  VAN: ["#00205B", "#00843D"], VGK: ["#B4975A"], WSH: ["#C8102E"], WPG: ["#041E42", "#AC162C"],
};

const NAVY = "#142336"; // the lightest surface accent text sits on
const NEUTRAL = ["#2a3a57", "#7fd3ff"]; // a club without a listed color

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function luminance(hex) {
  const [r, g, b] = rgb(hex).map((n) => {
    const c = n / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function lighten(hex, amount) {
  return `#${rgb(hex).map((n) => Math.round(n + (255 - n) * amount).toString(16).padStart(2, "0")).join("")}`;
}

// panel: the solid block behind the portrait. edge: its stripes. onPanel: text on the block.
// accent: the club color lightened until it reads as text (4.5:1) on dark navy.
export function teamColors(abbrev) {
  const [panel, second] = TEAM_COLORS[abbrev] ?? NEUTRAL;
  const edge = second ?? panel;
  let accent = edge.toLowerCase();
  for (let step = 1; contrast(accent, NAVY) < 4.5 && step <= 20; step += 1) accent = lighten(edge, step * 0.05);
  return { panel, edge, accent, onPanel: contrast(panel, "#09131f") >= contrast(panel, "#ffffff") ? "#09131f" : "#ffffff" };
}
