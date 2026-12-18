import { EXPLORE_GROUPS } from "../components/navSections.js";
import { Card, Disclosure, ResponsibleGamblingNote } from "../components/ui/system.jsx";

// Explore (PP-018): the secondary tools that used to be separate header tabs
// (Bets, Pick'em), plus pages reached only from inside others. Betting
// research comes last, behind its own heading and the responsible-gambling note.
export default function ExplorePage() {
  return (
    <main className="page explore-page">
      <div className="page-header"><h1>Explore</h1></div>
      <p className="page-subtitle">
        Extra ways to dig into the season: games and comparisons, how the model is doing, and optional betting research.
      </p>

      {EXPLORE_GROUPS.map((group) => (
        <section key={group.key} className="pp-section" aria-labelledby={`explore-${group.key}`}>
          <h2 id={`explore-${group.key}`} className="pp-eyebrow">{group.title}</h2>
          {group.betting && <ResponsibleGamblingNote />}
          <ul className="pp-grid">
            {group.items.map((item) => (
              <li key={item.to}>
                <Card to={item.to} title={item.label}>
                  <p className="pp-muted">{item.purpose}</p>
                </Card>
              </li>
            ))}
          </ul>
          {group.betting && (
            <Disclosure summary="What does PuckPulse's betting research include?">
              <p className="pp-muted">
                Bets puts the best sportsbook price for each side next to PuckPulse&apos;s own fair odds. My bets keeps
                the prices you tap in this browser only and grades them after the game. Report card compares
                PuckPulse&apos;s odds with the books&apos; closing lines over the week and season.
              </p>
            </Disclosure>
          )}
        </section>
      ))}
    </main>
  );
}
