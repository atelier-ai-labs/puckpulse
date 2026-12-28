// PP-031 browser QA: serves the SYNTHETIC test fixtures as the API, so a production build can be checked offline.
// Names and numbers are made up. Usage is in README.md beside this file. Node only, no packages.
import { createServer } from "node:http";
import { DNA, PLAYER } from "../../../../frontend/src/test/playerDnaFixture.js";
import { IMPACT } from "../../../../frontend/src/test/playerImpactFixture.js";

const PORT = 8031;
const none = { available: false, reason: "not_stored", through: null };

function respond(path) {
  if (path === "/players/impact") return IMPACT;
  if (path === "/players/1") return PLAYER;
  if (path === "/players/1/dna") return DNA;
  const other = path.match(/^\/players\/(\d+)\/dna$/); // every other skater: nothing stored
  if (other) {
    return {
      player_id: Number(other[1]), season_id: DNA.season_id,
      linemates: { ...none, rules: DNA.linemates.rules, splits: [], below_sample: 0, games: null },
      shots: { ...none, games_stored: 0, games_with_shots: 3, attempts: 0, goals: 0, xg: 0, unlocated: 0, shots: [] },
    };
  }
  return null;
}

createServer((req, res) => {
  const body = respond(new URL(req.url, "http://localhost").pathname);
  console.log(body ? 200 : 503, req.method, req.url); // also the request-count evidence
  res.writeHead(body ? 200 : 503, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(body ?? { detail: "Not part of the PP-031 fixture" }));
}).listen(PORT, "127.0.0.1", () => console.log(`PP-031 synthetic fixtures on http://127.0.0.1:${PORT}`));
