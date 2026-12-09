// A page's description and link-preview tags, set from its own data.
//
// index.html ships one site-wide description and preview (og:/twitter:) for every URL. On player pages that
// made all of them look alike to Google, which kept one and called the rest duplicates of it ("Duplicate,
// Google chose different canonical than user", 22 player pages, Nov 2026). A page with its own data calls
// setPageMeta; usePageTitle calls resetPageMeta on every route change, so a player's text never sticks to
// the next page.

const TAGS = [
  ["name", "description", "description"],
  ["property", "og:title", "title"],
  ["property", "og:description", "description"],
  ["name", "twitter:title", "title"],
  ["name", "twitter:description", "description"],
  ["property", "og:url", "url"],
];

const defaults = new Map(); // index.html's own values, read once, so the site-wide text lives in one place

function tag(attr, key) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  if (!defaults.has(key)) defaults.set(key, el.getAttribute("content") || "");
  return el;
}

export function setPageMeta({ title, description, url }) {
  const values = { title, description, url };
  for (const [attr, key, field] of TAGS) {
    if (values[field]) tag(attr, key).setAttribute("content", values[field]);
  }
}

export function resetPageMeta(url) {
  for (const [attr, key, field] of TAGS) {
    const el = tag(attr, key);
    el.setAttribute("content", field === "url" && url ? url : defaults.get(key));
  }
}

const POSITIONS = { C: "center", L: "left wing", R: "right wing", D: "defenseman", G: "goalie" };

function signed(n) {
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;
}

// "Robert Thomas, St. Louis Blues center: 6 G, 26 A, 32 PTS in 30 games this season, WAR +0.48 (67th of
// 534 forwards). Advanced stats and career totals." Only what this player's data really has.
export function playerDescription(p) {
  const name = `${p.first_name} ${p.last_name}`;
  const pos = POSITIONS[p.position_code] || "player";
  const who = p.team_name ? `${name}, ${p.team_name} ${pos}` : `${name}, ${pos}`;
  const season = [...(p.season_stats || [])].sort((a, b) => b.season_id - a.season_id)[0];
  let line = "";
  if (season && season.games_played) {
    const gp = `${season.games_played} game${season.games_played === 1 ? "" : "s"}`;
    if (p.position_code === "G" && season.save_pctg != null) {
      const sv = season.save_pctg.toFixed(3).replace(/^0/, "");
      const gaa = season.goals_against_avg != null ? `, ${season.goals_against_avg.toFixed(2)} GAA` : "";
      line = `: ${season.wins ?? 0}-${season.losses ?? 0}-${season.ot_losses ?? 0}, ${sv} save %${gaa} in ${gp} this season`;
    } else {
      line = `: ${season.goals} G, ${season.assists} A, ${season.points} PTS in ${gp} this season`;
    }
    const w = p.war;
    if (w && w.war != null && w.rank && w.of && w.group) {
      line += `, WAR ${signed(w.war)} (${ordinal(w.rank)} of ${w.of} ${w.group})`;
    }
  }
  return `${who}${line}. Advanced stats and career totals on PuckPulse.`;
}

function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}
