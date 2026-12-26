# PP-033 Beat the Pulse: scoring rules, evidence and limits

## Run

```
# preview built with VITE_API_BASE=http://127.0.0.1:8031, served on 127.0.0.1:4131
node docs/design/qa/PP-033/check.cjs
npm --prefix frontend test -- src/pages/PickemPage.test.jsx src/components/PickemCard.test.jsx src/components/PulseEntries.test.jsx src/utils/pickem.test.js
.git/backend-env/bin/python -m pytest backend/tests/test_pickem.py
```

`check.cjs` serves a synthetic, stateful pick'em API through browser routes and aborts every other origin. It runs at 390px with touch and 1440px with the keyboard, and writes `390-*.png` / `1440-*.png` here: first-visit, reveal, tonight, explore, scores, my-team, head-to-head-card and corrected. These captures come from Sol's run. The implementer couldn't produce them without a production build.

## Data contract (read-only, backwards compatible)

`POST /pickem/me` keeps every existing field. It adds:

- `puckpulse_picks` — `{game_id: {pick, home_win_prob} | null}` covering only the requested day's games that have a saved pick. Unpicked games are never revealed. `null` means no valid stored pregame pick.
- `paired` — `pickem.paired_summary()`: `scope: "all-time", games, you, puckpulse, pending, unresolved, unpaired, nights{won,lost,tied,incomplete}, streak{current,best}, last_night, history[≤14, newest first]`. The query covers every saved pick with no season filter, so the UI and share text label these figures **all-time**, never "season". The existing all-picks record and the public leaderboard are unchanged.

`vs_puckpulse` is unchanged for older clients. Its `you` counts every graded pick, paired or not, so the new UI never uses it for comparison. Nothing writes, and no schema, auth, persistence, lock or leaderboard behavior changed.

## Scoring rules

- **Paired game:** a saved pick (the existing server lock already refused late ones) plus a `game_predictions` row with the same game ID, home/away teams and game date. That table is written before puck drop and never updated. Live or reconstructed probabilities are never used. The Pick'em page used to compute "PuckPulse picks" from live `/season-sim` ratings; that is removed.
- **50/50 prediction:** treated as no model pick, matching `prediction_record.track_record`. The legacy `vs_puckpulse` and leaderboard SQL still count 0.50 as an away pick, and that is left as it was.
- **Results:** `RESULTS_CTE` (`game_results`, then nightly grading), recomputed on every request. Corrections flow through automatically. Nothing is cached.
- **Night:** the NHL game date. It is decided only when every paired game that night has a result. Until then it is `open`, and it is never shown or shared as won. More correct picks than the model wins the night; equal is a tie.
- **Unresolved:** a paired game still without a result 2+ days after its date. A missing result isn't proof the game was postponed or cancelled; it may just be ungraded. Its whole night stays **undecided** (`outcome: "unresolved"`, counted in `nights.incomplete` and listed separately), even if the other games were graded wins. It is never counted won, lost or tied, never becomes `last_night` or a result card, and doesn't advance the streak. When a result arrives, the night is scored like any correction.
- **Streak (proposed convention, for owner review):** nights won in a row. A loss resets it. Ties, idle nights and undecided (unresolved) nights leave it unchanged. Counting stops at the first open (still being played) night.
- **Today's postponed/cancelled games** (`gameScheduleState` PPD/CNCL/SUSP) are listed apart and are not pickable in the UI.

## Known limits

- The server lock (`pick_problem`) does not check `gameScheduleState`, so an API client could still pick a postponed game. Locks were left unchanged by instruction. The pick only scores if the game is played with a matching, same-date prediction.
- `game_predictions` has no lock timestamp to compare with `picked_at`. Pregame validity relies on the job logging only FUT/PRE games and never updating rows.
- After the reveal a fan may still switch sides before the lock (existing rule). Copying the model can only tie that game, never beat it.
- `todayISO()` is the browser's local date, while the server's "today" is Eastern. This mismatch is inherited from the existing Pick'em page. Near midnight, a far-west fan can see a different slate.
- The paired values in `check.cjs` are fixtures that test the UI. The arithmetic is verified by `backend/tests/test_pickem.py`.
- Not verified here: a real database, the live NHL feed, screen readers and the native share sheet (automation falls back to copying).
