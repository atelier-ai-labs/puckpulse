import { useId } from "react";
import { Disclosure } from "./ui/system.jsx";

const DEFINITIONS = [
  ["Shot on goal", "A shot the goalie had to stop, or a goal. Misses and blocked shots don't count."],
  ["Unblocked attempt", "A shot on goal or a missed shot. Blocked shots are left out because the shooter's location is less reliable."],
  ["Expected goals (xG)", "How likely an average shooter is to score from that spot and situation, from PuckPulse's model. 0.25 xG is a one-in-four chance; a team's xG adds up its chances."],
];

// PP-019's plain-language block beside a Game Center view. `explanation`
// comes from utils/gameExplainer.js. The view itself stays fully usable
// without it; the disclosure holds the exact numbers and definitions.
export default function GameExplainer({ explanation, away, home, source }) {
  const id = useId();
  if (!explanation) return null;
  return (
    <section className="gc-explain" aria-labelledby={`${id}-title`}>
      <h3 className="gc-explain-title" id={`${id}-title`}>What you&apos;re seeing</h3>
      <p className="gc-explain-line" aria-live="polite">{explanation.text}</p>
      <p className="gc-explain-guide">{explanation.guide}</p>
      <Disclosure summary={explanation.facts ? "Numbers and definitions" : "Definitions"}>
        {explanation.facts && (
          <table className="gc-explain-facts">
            <caption>{explanation.filters}</caption>
            <thead><tr><th scope="col"><span className="visually-hidden">Measure</span></th><th scope="col">{away}</th><th scope="col">{home}</th></tr></thead>
            <tbody>
              {explanation.facts.map((fact) => (
                <tr key={fact.label}><th scope="row">{fact.label}</th><td>{fact.away}</td><td>{fact.home}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <dl className="gc-explain-terms">
          {(explanation.definitions || DEFINITIONS).map(([term, meaning]) => (
            <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>
          ))}
        </dl>
        <p className="gc-explain-source">{source}</p>
      </Disclosure>
    </section>
  );
}
