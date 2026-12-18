import { phase, statusLabel } from "./gameStatus.js";

// On a dark backdrop, use a recognizable jersey shade even in light mode.
const colors = {
  ANA: "#a84514", BOS: "#805413", BUF: "#074da9", CAR: "#ab1b36",
  CBJ: "#174476", CGY: "#a71a30", CHI: "#a81837", COL: "#781d44",
  DAL: "#006749", DET: "#ac1234", EDM: "#aa4018", FLA: "#9c253b",
  LAK: "#485462", MIN: "#09543c", MTL: "#941e40", NJD: "#a71b36",
  NSH: "#865b11", NYI: "#105592", NYR: "#155fa9", OTT: "#982042",
  PHI: "#b74314", PIT: "#875b16", SEA: "#106070", SJS: "#006570",
  STL: "#10468e", TBL: "#134a95", TOR: "#094eaa", UTA: "#2c6697",
  VAN: "#125a84", VGK: "#806538", WPG: "#215686", WSH: "#931632",
};

function crest(team) {
  return team.darkLogo || team.logo?.replace(/_light\.svg$/, "_dark.svg");
}

function Club({ team, home, record }) {
  const name = team.commonName?.default || team.name?.default || team.abbrev;
  const city = team.placeName?.default;
  return (
    <div className={`gc-club${home ? " gc-host" : ""}`}>
      {crest(team) && <img src={crest(team)} alt="" />}
      <div>
        <span className="gc-fullname">{[city, name].filter(Boolean).join(" ")}</span>
        {city && <span aria-hidden="true">{city}</span>}
        <strong aria-hidden="true">{name}</strong>
        {team.sog != null && <small>{team.sog} shots on goal</small>}
        {record && <small className="game-team-record">{record}</small>}
      </div>
    </div>
  );
}

export default function GameHero({ game, awayRecord, homeRecord }) {
  const { awayTeam: away, homeTeam: home } = game;
  const venue = [game.venue?.default, game.venueLocation?.default].filter(Boolean).join(" · ");
  return (
    <div className="gc-marquee" style={{
      "--gc-left": colors[away.abbrev] || "#693157",
      "--gc-right": colors[home.abbrev] || "#214f8c",
    }}>
      {crest(away) && <img alt="" className="gc-ghost gc-left" src={crest(away)} />}
      {crest(home) && <img alt="" className="gc-ghost gc-right" src={crest(home)} />}
      <Club team={away} record={awayRecord} />
      <div className="gc-score">
        <div className="gc-final">{statusLabel(game)}</div>
        <div className="gc-result" aria-label={phase(game) === "upcoming" ? "versus" : `${away.score} to ${home.score}`}>
          {phase(game) === "upcoming" ? "VS" : <>{away.score ?? 0}<span />{home.score ?? 0}</>}
        </div>
        <span className="gc-venue">{venue}</span>
      </div>
      <Club team={home} record={homeRecord} home />
    </div>
  );
}
