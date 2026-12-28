import { LEAGUE_TAB, WILD_CARD_TAB, CONFERENCE_TABS } from "../config.js";

function DivisionTabs({ divisions, active, onSelect, disabled }) {
  const mode = active === LEAGUE_TAB ? "league"
    : CONFERENCE_TABS.includes(active) ? "conference"
    : active?.startsWith(WILD_CARD_TAB) ? "wildcard" : "division";
  const scopes = mode === "division" ? divisions : mode === "conference" || mode === "wildcard" ? CONFERENCE_TABS : [];
  const currentScope = mode === "wildcard" ? (active?.split(" — ")[1] || CONFERENCE_TABS[0]) : scopes.includes(active) ? active : scopes[0];
  const conference = CONFERENCE_TABS.includes(currentScope) ? currentScope
    : ["Central", "Pacific"].includes(active) ? "Western" : "Eastern";
  const selectScope = (scope) => onSelect(mode === "wildcard" ? `${WILD_CARD_TAB} — ${scope}` : scope);
  const selectMode = (next) => {
    if (next === mode) return;
    if (next === "division") onSelect(divisions[0]);
    if (next === "conference") onSelect(conference);
    if (next === "wildcard") onSelect(`${WILD_CARD_TAB} — ${conference}`);
    if (next === "league") onSelect(LEAGUE_TAB);
  };
  return (
    <div className={`${disabled ? "division-tabs division-tabs-disabled" : "division-tabs"} standings-mode-tabs`}>
      {[ ["division", "Division"], ["wildcard", "Wild Card"], ["conference", "Conference"], ["league", "League"] ].map(([key, label]) => (
        <button
          key={key}
          type="button"
          className={key === mode ? "division-tab division-tab-active" : "division-tab"}
          onClick={() => selectMode(key)}
          aria-pressed={key === mode}
          disabled={disabled}
        >
          {label}
        </button>
      ))}
      {scopes.length > 0 && (
        <div className="standings-scopes" role="group" aria-label={mode === "division" ? "Division" : "Conference"}>
          {scopes.map((scope) => (
            <button type="button" key={scope} disabled={disabled} aria-pressed={currentScope === scope}
                    aria-label={scope} onClick={() => selectScope(scope)}>
              {scope === "Metropolitan" ? "Metro" : scope}
            </button>
          ))}
        </div>
      )}
      {scopes.length > 0 && (
        <label className="standings-scope-label">
          <span>{mode === "division" ? "Division" : "Conference"}</span>
          <select
            aria-label={`Choose ${mode} scope`}
            value={currentScope}
            onChange={(e) => selectScope(e.target.value)}
            disabled={disabled}
          >
            {scopes.map((scope) => <option key={scope} value={scope}>{scope}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

export default DivisionTabs;
