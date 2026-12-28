"""
Does each number in a post mean what its story says it means? (PP-035)

"The number appears in the sources" let through a post that gave one player
another candidate's goals, a pair's halves swapped, and 5-on-5 goals called
power-play goals (Astra's review, 2026-12-27). So every number the post may use
is a Fact with what it counts, whose it is, the situation and the stretch of
games, and it comes only from the story that was picked, or from lookups about
the people and teams in it. A number has to fit one Fact in every respect the
sentence states, and has to state the situation or stretch where leaving it out
misleads.

The wording rules are patterns, so they can miss a claim made in a way nobody
thought of; the owner still reads every post. When a rule can't tell, it lets
the words through, except for the two things a reader can't see are missing:
that a number is 5-on-5 only, and that it's only the last 10 games.
"""

import json
import re
from dataclasses import dataclass, field

# What fans call each team, lowercase; the abbreviation is matched too.
TEAM_WORDS = {
    "ANA": ("anaheim", "ducks"), "BOS": ("boston", "bruins"), "BUF": ("buffalo", "sabres"),
    "CAR": ("carolina", "hurricanes", "canes"), "CBJ": ("columbus", "blue jackets", "jackets"),
    "CGY": ("calgary", "flames"), "CHI": ("chicago", "blackhawks", "hawks"), "COL": ("colorado", "avalanche", "avs"),
    "DAL": ("dallas", "stars"), "DET": ("detroit", "red wings", "wings"), "EDM": ("edmonton", "oilers"),
    "FLA": ("florida", "panthers", "cats"), "LAK": ("los angeles", "kings"), "MIN": ("minnesota",),  # not "wild": "that was wild"
    "MTL": ("montreal", "canadiens", "habs"), "NJD": ("new jersey", "devils"), "NSH": ("nashville", "predators", "preds"),
    "NYI": ("islanders", "isles"), "NYR": ("rangers",), "OTT": ("ottawa", "senators", "sens"),
    "PHI": ("philadelphia", "philly", "flyers"), "PIT": ("pittsburgh", "penguins", "pens"),
    "SEA": ("seattle", "kraken"), "SJS": ("san jose", "sharks"), "STL": ("st. louis", "st louis", "blues"),
    "TBL": ("tampa bay", "tampa", "lightning", "bolts"), "TOR": ("toronto", "maple leafs", "leafs"),
    "UTA": ("utah", "mammoth"), "VAN": ("vancouver", "canucks", "nucks"), "VGK": ("vegas", "golden knights", "knights"),
    "WPG": ("winnipeg", "jets"), "WSH": ("washington", "capitals", "caps"),
}
SKIP_KEYS = {"how_to_say_it", "earlier_post", "game_id", "number", "weight_lbs", "birth_date", "height", "season"}

# What a key's number counts: (pattern on the key, measure). The first match wins.
MEASURES = [
    (r"xgoals?_for_pct|share_of_expected|share_apart|xg_share", "share"),
    (r"playoff_(odds|pct)", "playoff_odds"),
    (r"win_chance|win_prob", "win_chance"),
    (r"expected_goals_against|xg_against", "xgoals_against"), (r"expected_goals_for|xg_for", "xgoals_for"),
    (r"expected_goals|individual_xgoals|ixg", "xgoals"),
    (r"attempts", "attempts"), (r"^shots$", "shots"), (r"minutes", "minutes"),
    (r"^losses", "losses"), (r"^wins$", "wins"), (r"^(games|gp|games_played|matched_games)$", "games"),
    (r"^(points|pts)$", "points"), (r"^(a|assists)$", "assists"), (r"^(g|goals)$|^goals_5_on_5$", "goals"),
    (r"^goals_(for|against)$", "team_goals"), (r"^(pp_pts|power_play_points)$", "pp_points"), (r"^plus_minus$", "plus_minus"),
    (r"^games_that_night$", "night_games"),
]
PCT = {"share", "playoff_odds", "win_chance"}
SAID_AS = {"goals": "goals", "xgoals": "expected goals", "xgoals_for": "expected goals for", "xgoals_against": "expected goals against",
           "attempts": "unblocked shot attempts", "shots": "shots on goal", "share": "share of expected goals, in %",
           "playoff_odds": "playoff odds, in %", "win_chance": "win probability, in %", "minutes": "minutes", "games": "games",
           "wins": "wins", "losses": "losses", "points": "points", "assists": "assists", "team_goals": "the team's goals",
           "pp_points": "power-play points", "plus_minus": "plus-minus", "night_games": "games that night"}


@dataclass(frozen=True)
class Fact:
    value: float
    measure: str | None = None
    players: frozenset = frozenset()  # surnames; empty when it's a team's or a game's number
    teams: frozenset = frozenset()
    situation: str | None = None  # "5v5", "all"
    span: str | None = None  # "season", "last", "career", "then", "since", "now"
    half: str | None = None  # a pair's "together" or "apart"
    when: str | None = None  # "pregame" or "live", for a win probability
    step: str | None = None  # "before" or "after", for odds that moved
    from_story: bool = True


@dataclass
class Story:
    facts: list[Fact] = field(default_factory=list)
    players: set = field(default_factory=set)  # surnames the post may name
    teams: set = field(default_factory=set)
    scores: dict = field(default_factory=dict)  # "3-2", "7-3", "28-6-3" -> the spans it's from ("then", "since", None...)
    text: str = ""  # the story's and lookups' own words, for clocks, dates and names
    last_games: int | None = None


def surname(name: str) -> str:
    return name.split()[-1].lower() if name.split() else ""


def team_codes(text: str) -> set[str]:
    low = str(text).lower()
    return {c for c, words in TEAM_WORDS.items()
            if re.search(rf"\b{c}\b", str(text)) or any(re.search(rf"(?<![\w.]){re.escape(w)}\b", low) for w in words)}


def _measure(key: str) -> str | None:
    return next((m for pattern, m in MEASURES if re.search(pattern, key)), None)


def _names(node) -> set[str]:
    """Every player named under a story's or lookup's usual keys."""
    out = set()
    if isinstance(node, dict):
        for k, v in node.items():
            if k in ("player", "scorer", "name") and isinstance(v, str) and not (k == "name" and team_codes(v)):
                out.add(v)
            elif k == "players" and isinstance(v, list):
                out |= {x for x in v if isinstance(x, str)}
            out |= _names(v)
    elif isinstance(node, list):
        for v in node:
            out |= _names(v)
    return out


def _add_score(story: Story, score: str, span: str | None) -> None:
    story.scores.setdefault(_record(score), set()).add(span)


def _record(text: str) -> str:
    return re.sub("[‑–]", "-", text)


def _walk(node, story: Story, ctx: dict, from_story: bool, key: str = "") -> None:
    if isinstance(node, dict):
        ctx = dict(ctx)
        who = node.get("player") or node.get("scorer") or node.get("name")
        if isinstance(who, str) and not team_codes(who):
            # A swing's numbers are the team's win probability, not the scorer's.
            ctx["players"] = frozenset() if "scorer" in node else frozenset({surname(who)})
        elif isinstance(node.get("players"), list):
            ctx["players"] = frozenset(surname(p) for p in node["players"])
        own, result = node.get("team"), node.get("result")
        if own and team_codes(own):
            ctx["teams"] = frozenset(team_codes(own))
        period = str(node.get("period", ""))
        if period:
            ctx["situation"] = "5v5" if "5-on-5" in period else "all" if "all situations" in period else ctx.get("situation")
            ctx["span"] = "last" if period.startswith("last") else "season" if "season" in period else ctx.get("span")
        for k, v in node.items():
            if k in SKIP_KEYS:
                continue
            c = dict(ctx)
            if k.startswith("career"):
                c.update(span="career", situation="all")
            elif k.startswith("recent_") and k != "recent_newest_first":
                continue  # other seasons: never "this season"
            elif k in ("this_season", "skaters", "goalies"):
                c.update(span="season", situation="all")
            elif k == "standing":
                c.update(span="season", situation="all", players=frozenset())
            elif k == "advanced_5v5":
                c.update(span="season", situation="5v5")
            elif k in ("then", "since", "now"):
                c["span"] = k
            elif k == "share_apart_pct" and isinstance(v, dict):
                for name, share in v.items():
                    _walk(share, story, {**c, "players": frozenset({surname(name)}), "half": "apart"}, from_story, k)
                continue
            if k.startswith("winner_") and isinstance(result, dict):
                c["teams"] = frozenset(team_codes(result.get("winner") or ""))
            if k == "result" and isinstance(v, dict) and (goals := re.match(r"(\d+)-(\d+)", str(v.get("score", "")))):
                for side, n in zip(("winner", "loser"), goals.groups()):  # "scored 7" from a 7-3 win
                    story.facts.append(Fact(float(n), "team_goals", teams=frozenset(team_codes(v.get(side) or "")), from_story=from_story))
            if "together" in k:
                c["half"] = "together"
            if "win_chance" in k or "win_prob" in k:
                c["when"] = "pregame" if "pregame" in k else "live"
            c["step"] = "before" if "_before_" in k else "after" if "_after_" in k else None
            _walk(v, story, c, from_story, k)
    elif isinstance(node, list):
        for v in node:
            _walk(v, story, ctx, from_story, key)
    elif isinstance(node, bool) or node is None:
        return
    elif isinstance(node, (int, float)):
        measure = _measure(key)
        if measure == "games" and ctx.get("span") == "last" and from_story:
            story.last_games = int(node)
        story.facts.append(Fact(float(node), measure, ctx.get("players", frozenset()), ctx.get("teams", frozenset()),
                                ctx.get("situation"), ctx.get("span"), ctx.get("half"), ctx.get("when"), ctx.get("step"), from_story))
    elif isinstance(node, str):
        for score in re.findall(r"(?<![\d-])\d{1,2}[-‑–]\d{1,2}(?:[-‑–]\d{1,2})?(?![\d-])", node):
            _add_score(story, score, ctx.get("span"))
        # "0:11 left" may be said as "11 seconds left".
        story.facts += [Fact(float(s), from_story=from_story) for s in re.findall(r"\b0:(\d{2})\b", node)]


def story_of(candidate: dict, lookups: list[str] = ()) -> Story:
    """Everything the post about this candidate may say: its own facts, and the parts of the lookups about its people."""
    facts = candidate.get("facts") or {}
    story = Story(text=json.dumps({k: v for k, v in facts.items() if k not in ("earlier_post", "how_to_say_it")}, ensure_ascii=False))
    story.players = {surname(n) for n in _names(facts)}
    story.teams = {c for k, v in facts.items() if k not in ("earlier_post", "how_to_say_it")
                   for c in team_codes(v if isinstance(v, str) else json.dumps(v, ensure_ascii=False))}
    _walk(facts, story, {}, True)
    wins, losses = (next((f.value for f in story.facts if f.measure == m and f.span == "last"), None) for m in ("wins", "losses"))
    if wins is not None and losses is not None:
        _add_score(story, f"{wins:g}-{losses:g}", "last")
    for f in ("then", "since", "now"):  # a follow-up's records, one per stretch
        w, x = (next((g.value for g in story.facts if g.measure == m and g.span == f), None) for m in ("wins", "losses"))
        if w is not None and x is not None:
            _add_score(story, f"{w:g}-{x:g}", f)
    teams, players = set(story.teams), set(story.players)
    for output in lookups:
        try:
            data = json.loads(output)
        except (TypeError, ValueError):
            continue
        if not isinstance(data, dict) or data.get("error"):
            continue
        about = team_codes(data.get("team") or json.dumps({k: data.get(k) for k in ("home", "away", "game", "teams")}, ensure_ascii=False))
        if isinstance(data.get("name"), str):  # find_player: someone in the story, or on a team in it
            if surname(data["name"]) not in players and not about & teams:
                continue
        elif about and not about & teams:
            continue
        _walk(data, story, {"situation": "all"}, False)
        story.players |= {surname(n) for n in _names(data)}
        story.text += "\n" + json.dumps({k: v for k, v in data.items() if not k.startswith("recent_seasons")}, ensure_ascii=False)
    return story


# --- reading a post ----------------------------------------------------------------

SENTENCE = re.compile(r"\n+|(?<=[.!?])(?<!\bSt\.)(?<!\bvs\.)(?<!\b[A-Z]\.)(?<!\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.)\s+")
CLOCK = re.compile(r"\b\d{1,2}:\d{2}\b")
RECORD = re.compile(r"(?<![\w.:+-])\d{1,2}[-‑–]\d{1,2}(?:[-‑–]\d{1,2})?(?![\w-])(?!\.\d)")
MANPOWER = re.compile(r"\b[3-6][- ]?(?:on|v)[- ]?[3-6]\b", re.I)
ORDINAL = re.compile(r"\b\d+(?:st|nd|rd|th)\b", re.I)
DATE = re.compile(r"\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?"
                  r"|nov(?:ember)?|dec(?:ember)?)\.? \d{1,2}\b", re.I)
NUM = re.compile(r"(?<![\w.])([+\-−]?)(\d+(?:,\d{3})*(?:\.\d+)?)(\s?%|\s?percent\b)?", re.I)

FIVE = re.compile(r"\b(?:5|five)[- ]?(?:on|v)[- ]?(?:5|five)\b|\beven strength\b", re.I)
OTHER_SITUATION = re.compile(r"\bpower[- ]?plays?\b|\bpp\b|\bshort-?handed\b|\bpenalty kill\b|\bman advantage\b|\b(?:5|4|3)[- ]?(?:on|v)[- ]?(?:4|3)\b"
                             r"|\bempty[- ]net(?:ters?)?\b", re.I)
SEASON = re.compile(r"\bseason\b|\byear\b", re.I)
RECENT = re.compile(r"\b(?:last|past|previous) (?:\d+|few|several|couple)\b|\b(?:last night|this week|this month|tonight|lately|recently)\b", re.I)
CAREER = re.compile(r"\bcareer\b", re.I)
PAST = re.compile(r"\b(?:then|had|was|were|when|ago|told|said|back|earlier|first|from)\b|" + DATE.pattern, re.I)
SINCE = re.compile(r"\bsince\b|\bafter that\b|\bfrom then\b", re.I)
TOGETHER = re.compile(r"\btogether\b|\bshar(?:e|es|ing) the ice\b|\bpaired?\b|\bside by side\b|\bboth\b", re.I)
APART = re.compile(r"\bapart\b|\bwithout\b|\bseparat|\baway from\b|\bsplit\b|\balone\b", re.I)
PREGAME = re.compile(r"\bpre-?game\b|\bbefore (?:the game|puck drop)\b|\bgoing in\b|\bopening faceoff\b", re.I)
LIVE = re.compile(r"\blive\b|\bin-game\b", re.I)
PLAYOFF = re.compile(r"\bplayoffs?\b|\bpostseason\b", re.I)
WIN_CHANCE = re.compile(r"\bwin (?:probability|odds|chance)\b|\b(?:chance|odds|shot) (?:to (?:win|beat)|against|of (?:winning|beating))\b", re.I)
XG_BEFORE = re.compile(r"\b(?:worth|valued?|expected|deserved|should(?:'ve| have)?|model|earned|only (?:good )?for)\b[^.!?,;\d]{0,45}$", re.I)
XG_WORDS = re.compile(r"\b(?:expected|worth|chances?|xg|deserv\w*|earned|should)\b", re.I)
WON_BEFORE = re.compile(r"\bwon\s+(?:just\s+|only\s+)?$", re.I)
LOST_BEFORE = re.compile(r"\blost\s+(?:just\s+|only\s+)?$", re.I)
EARLIER = re.compile(r"\b(?:from|was|were|had been|after|before)\b[^.!?\d]*$", re.I)
FOR_BEFORE = re.compile(r"\b(?:creat|generat|produc)\w*\b[^.!?\d]{0,20}$", re.I)
AGAINST_BEFORE = re.compile(r"\b(?:allow|conced|g[ai]ve(?:n)? up|surrender)\w*\b[^.!?\d]{0,20}$", re.I)
FILL = r"(?:(?:of|the|his|their|its|actual|real|total|whole|5-on-5|five-on-five|more|just|only|unblocked|even strength|expected|power[- ]play|pregame|live)\s+)*"
AFTER = [(re.compile(rf"^[\s-]*(?:\w+\s)?{FILL}?(?:expected goals?|xg\b|expected\b)", re.I), "xgoals"),
         (re.compile(rf"^[\s-]*{FILL}(?:power[- ]play points?)", re.I), "pp_points"),
         (re.compile(rf"^[\s-]*{FILL}(?:goals?|scored)\b", re.I), "goals"),
         (re.compile(rf"^[\s-]*{FILL}(?:shot attempts|attempts|shots?|chances|looks)\b", re.I), "attempts"),
         (re.compile(rf"^[\s-]*{FILL}(?:wins?|victories)\b|^\s*of (?:their|its|the|those) last\b", re.I), "wins"),
         (re.compile(rf"^[\s-]*{FILL}(?:loss(?:es)?)\b", re.I), "losses"),
         (re.compile(rf"^[\s-]*{FILL}games?\b", re.I), "games"), (re.compile(rf"^[\s-]*{FILL}points?\b", re.I), "points"),
         (re.compile(rf"^[\s-]*{FILL}(?:assists?|helpers)\b", re.I), "assists"), (re.compile(rf"^[\s-]*{FILL}min(?:ute)?s?\b", re.I), "minutes")]
SAME = {"xgoals": {"xgoals", "xgoals_for", "xgoals_against"}, "attempts": {"attempts", "shots"}, "goals": {"goals", "team_goals"},
        "games": {"games", "night_games"}}

# A team that's the object of the sentence, not who it's about: "against Tampa Bay", "beat the Devils".
OBJECT = re.compile(r"\b(?:against|versus|vs\.?|over|past|into|in|at|from|by|to|beat|beats|beating|defeat|defeats|defeated|top|topped|tops|edged|stunned|upset|visiting|for|shut out|shuts out|blanked|downed|outlasted|crushed|knocked off|took down|handled|hosting)\s+(?:the\s+)?(?:"
                    + "|".join([*TEAM_WORDS, *(re.escape(w) for words in TEAM_WORDS.values() for w in words)]) + r")\b", re.I)
COMPUTED = re.compile(r"\b(?:doubl(?:e|ed|ing)|twice|tripl(?:e|ed|ing)|three times)\b", re.I)
RANKED = re.compile(r"\bleague[- ]leading\b|\blead(?:s|ing)? the (?:league|nhl)\b|\b(?:best|worst|most|fewest|first|last) in the (?:league|nhl)\b"
                    r"|\b(?:career|season|franchise)[- ](?:high|low|best|worst|record)\b", re.I)
FULL_NAME = re.compile(r"\b([A-Z][a-zà-ÿ'’-]+|[A-Z]\.) ([A-Z][A-Za-zà-ÿ'’-]+)\b")
NOT_NAMES = {"stanley", "cup", "puckpulse", "puck", "pulse", "nhl", "saturday", "sunday", "monday", "tuesday", "wednesday", "thursday",
             "friday", "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november",
             "december", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec", "on", "in", "with", "when",
             "and", "but", "the", "since", "for", "only", "then", "apart", "together", "remember",
             "eastern", "western", "conference", "atlantic", "metropolitan", "central", "pacific", "division", "new", "san", "los",
             "st", "st.", "tampa", "las", "blue", "red", "golden", "maple", "garden", "square", "madison", "christmas", "eve",
             *(w for words in TEAM_WORDS.values() for team in words for w in team.split())}


def _teams_at(text: str) -> list[tuple[int, str]]:
    low, out = text.lower(), []
    for code, words in TEAM_WORDS.items():
        out += [(m.start(), code) for m in re.finditer(rf"\b{code}\b", text)]
        out += [(m.start(), code) for w in words for m in re.finditer(rf"(?<![\w.]){re.escape(w)}\b", low)
                if text[m.start()].isupper() or w not in ("stars", "kings", "blues", "wings", "hawks", "cats", "jets", "caps", "flames", "sharks",
                                                          "knights", "lightning", "bolts", "devils", "panthers", "rangers", "jackets")]
    return sorted(set(out))


def _players_at(text: str, names: set[str]) -> list[tuple[int, str]]:
    return sorted((m.start(), n) for n in names if n for m in re.finditer(rf"(?<!\w){re.escape(n)}(?:'s|’s)?(?!\w)", text.lower())
                  if text[m.start()].isupper())


def _mask(text: str) -> str:
    """The text with clocks, records, dates and manpower blanked, so only counted things are left as numbers."""
    for pattern in (CLOCK, DATE, MANPOWER, RECORD, ORDINAL):
        text = pattern.sub(lambda m: "_" * len(m.group(0)), text)
    return text


def _said_measure(before: str, after: str, percent: bool) -> str | None:
    if percent:
        return "pct"
    said = next((m for pattern, m in AFTER if pattern.search(after)), None)
    if said in (None, "goals") and XG_BEFORE.search(before):
        return "xgoals"  # "chances worth 9.4", "his chances were worth 9.4 goals"
    if said is None and WON_BEFORE.search(before):
        return "wins"
    if said is None and LOST_BEFORE.search(before):
        return "losses"
    if said == "xgoals" or said is None:
        if AGAINST_BEFORE.search(before) and said:
            return "xgoals_against"
        if FOR_BEFORE.search(before) and said:
            return "xgoals_for"
    return said


def _fits_measure(fact: Fact, said: str | None) -> bool:
    if said is None or fact.measure is None:
        return said is None or said not in ("goals", "xgoals", "wins", "losses", "assists", "points") or not fact.from_story and fact.measure == said
    if said == "pct":
        return fact.measure in PCT
    if said in ("xgoals_for", "xgoals_against"):
        return fact.measure in (said, "xgoals")
    return fact.measure in SAME.get(said, {said})


def _who(sentence: str, at: int, fact: Fact, others: set[str], both_apart: list[float]) -> bool:
    """Whether the sentence gives this number to the fact's own player or team, or leaves it open."""
    names = _players_at(sentence, set(fact.players) | others)
    if fact.players:
        if not names:
            if not fact.from_story:
                return False  # a teammate's number from a lookup has to name him
            before = [c for p, c in _teams_at(OBJECT.sub(lambda m: "_" * len(m.group(0)), sentence)) if p < at]
            return not before or bool(re.search(r"\b(?:he|his|him|they|them|their)\b", sentence, re.I)) or len(fact.players) > 1
        if fact.half == "apart" and len(both_apart) == 2 and re.search(r"\b(\w[\w'’-]*) (?:and|or|&) (?:\w+\s)?(\w[\w'’-]*)\b", sentence):
            pair = [n for _, n in names][:2]
            joined = len(pair) == 2 and len(re.sub(r"\W+", " ", sentence[names[0][0] + len(pair[0]):names[1][0]]).split()) <= 2 \
                and re.search(r"\b(?:and|or)\b|&", sentence[names[0][0]:names[1][0]])
            if joined:  # "apart, Yamamoto and Hayton are at 52% and 46%": in that order
                return pair[both_apart.index(fact.value)] in fact.players if fact.value in both_apart else True
        if owner := re.match(r"\S*\s+(?:with|for|from)\s+(?:[A-Z][\w.'’-]*\s+)?([A-Z][\w'’-]*\w)", sentence[at:].replace(" %", "%")):
            if owner.group(1).lower() in {n for _, n in names}:  # "52% with Yamamoto"
                return owner.group(1).lower() in fact.players
        before = [n for p, n in names if p < at]
        return (before[-1] if before else names[0][1]) in fact.players
    if fact.teams and fact.measure not in ("night_games", "games"):
        if re.search(r"\ba team\b[^,;]*$", sentence[:at], re.I):
            return True  # "lost to a team we gave 38%": the other one
        before = [c for p, c in _teams_at(OBJECT.sub(lambda m: "_" * len(m.group(0)), sentence)) if p < at]
        nearest = [c for p, c in _teams_at(sentence) if p < at][-1:]  # "lost to Columbus, who had a 38% chance"
        return not before or before[-1] in fact.teams or nearest[0] in fact.teams
    return True


def _fits_situation(fact: Fact, sentence: str, text: str, near: str) -> bool:
    """`near` is the sentence between the numbers on either side: "3 goals, 2 of them at 5-on-5" is two claims."""
    if OTHER_SITUATION.search(MANPOWER.sub("", sentence)) or re.search(r"\b(?:5|4|3)[- ]?(?:on|v)[- ]?(?:4|3)\b", sentence):
        return fact.measure == "pp_points" or fact.measure in ("win_chance", "playoff_odds", None)
    if fact.situation == "5v5":
        return bool(FIVE.search(text))
    if fact.situation == "all" and fact.measure not in ("win_chance", "playoff_odds", "games", None):
        return not FIVE.search(near)
    return True


# When a number in a follow-up is from. A "since ..." phrase runs to the end of its clause, so the date or the "I told
# you" inside it isn't read as "then".
SINCE_PHRASE = re.compile(r"\b(?:since|after that|from then on)\b[^,;:.!?—–]*", re.I)
THEN_CUE = re.compile(r"\b(?:then|had|was|were|when|ago|told|said|wrote|called|back|earlier|before|from)\b"
                      r"|\bin (?:september|october|november|december|january|february|march|april)\b|" + DATE.pattern, re.I)
NOW_CUE = re.compile(r"\b(?:now|today|currently|is|are|has|have|this season)\b|\b(?:he|she|it|they|you)['’](?:s|re|ve)\b", re.I)
CLAUSE = re.compile(r"[,;:](?=\s)|\s[—–-]\s|—|\b(?:and|but|while)\b(?=\s+(?:he|she|they|it|is|are|was|were|has|have|had|now|since)\b)", re.I)


def _cue(clause: str, at: int, end: int) -> set[str] | None:
    """The periods a clause puts the number at `at` in, or None if it doesn't say."""
    if re.search(r"\bfrom\s+(?:just\s+)?$", clause[:at], re.I):
        return {"then"}
    if re.search(r"\bto\s+(?:just\s+)?$", clause[:at], re.I):
        return {"since", "now"}  # "from 1 goal to 7"
    since = [(m.start(), m.end(), "since") for m in SINCE_PHRASE.finditer(clause)]
    bare = SINCE_PHRASE.sub(lambda m: "_" * len(m.group(0)), clause)
    cues = sorted(since + [(m.start(), m.end(), "then") for m in THEN_CUE.finditer(bare)])
    before, after = [c for c in cues if c[0] < at], [c for c in cues if c[0] >= end]
    if before or after:
        nearest = before[-1] if before else after[0]
        if nearest[2] == "then" and after and after[0][2] == "since" and NOW_CUE.search(bare[nearest[1]:at]):
            return {"since"}
        return {nearest[2]}
    return {"now"} if NOW_CUE.search(clause) else None


def _periods(text: str, at: int, end: int) -> set[str]:
    """Which of "then", "since" and "now" the post puts the number at `at` in; empty if it never says."""
    sentences, start = [], 0
    for m in [*SENTENCE.finditer(text), None]:
        sentences.append((start, m.start() if m else len(text)))
        start = m.end() if m else start
    here = next(i for i, (s, e) in enumerate(sentences) if s <= at < e)

    def clauses(i: int) -> list[tuple[int, int]]:
        (s, e), cuts = sentences[i], []
        for m in CLAUSE.finditer(text, s, e):
            cuts.append((s, m.start()))
            s = m.end()
        return [*cuts, (s, e)]

    own = clauses(here)
    n = next((i for i, (s, e) in enumerate(own) if s <= at < e), 0)
    found = [_cue(text[s:e], at - s, end - s) for s, e in own]
    if found[n] and found[n] != {"now"}:
        return found[n]
    told = lambda s, e: _cue(text[s:e], e - s, e - s)  # noqa: E731 - what a clause without the number sets up
    earlier = [told(s, e) for s, e in own[:n]]
    if found[n] is None:
        # The nearest clause of the sentence that says, earlier ones first.
        if inherited := next((c for c in reversed(earlier) if c), None) or next((_cue(text[s:e], 0, 0) for s, e in own[n + 1:]
                                                                                 if _cue(text[s:e], 0, 0)), None):
            return inherited
    previous = next((c for i in range(here - 1, -1, -1) for s, e in reversed(clauses(i)) if (c := told(s, e))), None)
    if found[n] == {"now"}:  # "Since then he's been hot. He has 6 goals."
        return {"now", "since"} if {"since"} in (previous, *earlier) else {"now"}
    return previous or set()


def _fits_span(fact: Fact, sentence: str, text: str, last: int | None, periods: set[str]) -> bool:
    recent = RECENT.search(sentence)
    if fact.span == "last":
        return bool(re.search(rf"\b(?:last|past|previous) {last}\b", text, re.I)) and not (SEASON.search(sentence) and not recent)
    if fact.span == "career":
        return bool(CAREER.search(sentence))
    if CAREER.search(sentence):
        return fact.span is None
    if fact.span in ("then", "since"):
        return fact.span in periods
    if fact.span == "season":
        return not recent
    if fact.span == "now":
        return not recent and (not periods or "now" in periods)
    return True


def _fits_when(fact: Fact, sentence: str) -> bool:
    if fact.measure == "win_chance":
        if PLAYOFF.search(sentence):
            return False
        return not (LIVE.search(sentence) if fact.when == "pregame" else PREGAME.search(sentence))
    if fact.measure == "playoff_odds":
        return not WIN_CHANCE.search(sentence)
    if fact.half:
        together, apart = bool(TOGETHER.search(sentence)), bool(APART.search(sentence))
        return together == apart or together == (fact.half == "together")
    return True


def _label(f: Fact, last: int | None) -> str:
    """The fact in words, for telling the writer what the number really is."""
    who = " and ".join(sorted(p.title() for p in f.players)) or "/".join(sorted(f.teams))
    bits = [who and f"{who}'s", SAID_AS.get(f.measure, "number"), {"5v5": "at 5-on-5"}.get(f.situation),
            {"season": "this season", "last": f"in the last {last} games", "career": "in his career", "then": "when the story was first told",
             "since": "since the story was first told", "now": "now"}.get(f.span), f.half and f"when {f.half}", f.when]
    return " ".join(b for b in bits if b)


def check_text(text: str, story: Story, elsewhere: list[Story] = ()) -> list[str]:
    """Problems with one text (the post, or the title) as claims about its story."""
    problems, others = [], set().union(*(s.players for s in elsewhere), story.players) if elsewhere else set(story.players)
    known = story.text.lower()
    for token in {m.group(0) for m in CLOCK.finditer(text)} | {m.group(0) for m in ORDINAL.finditer(text)}:
        if token.lower() not in known:
            problems.append(f"{token} isn't in the story's facts.")
    for m in DATE.finditer(text):
        month, number = m.group(0)[:3].lower(), re.search(r"\d+", m.group(0)).group(0)
        if not re.search(rf"\b{month}[a-z]*\.? {number}\b", known):
            problems.append(f"{m.group(0)} isn't a date in the story's facts.")
    for m in RECORD.finditer(text):
        if MANPOWER.fullmatch(m.group(0)):
            continue
        spans = story.scores.get(_record(m.group(0)))
        if not spans:
            problems.append(f"{m.group(0)} isn't this story's score or record.")
        elif (dated := spans & {"then", "since"}) and not dated & _periods(text, m.start(), m.end()):
            when = " and ".join({"then": "from when the story was first told", "since": "since then"}[s] for s in sorted(dated))
            problems.append(f"{m.group(0)} is their record {when}: say so, next to it.")
    for player in {n for _, n in _players_at(text, others)} - story.players:
        problems.append(f"{player.title()} isn't in this story.")
    words = re.findall(r"[A-Za-zà-ÿ'’-]{4,}", text)
    if sum(w[0].isupper() for w in words) <= 0.6 * len(words):  # a Title Case headline would look like names all through
        for a, b in FULL_NAME.findall(text):
            if a.lower().strip(".") not in NOT_NAMES and b.lower() not in NOT_NAMES and b.lower().removesuffix("'s").removesuffix("’s") not in others \
                    and a.lower() not in others and f"{a} {b}".lower().removesuffix("'s") not in known:
                problems.append(f"{a} {b} isn't in this story's facts.")
    for pattern, why in ((COMPUTED, "is a calculation of your own"), (RANKED, "is a ranking the facts don't give")):
        if (m := pattern.search(text)) and m.group(0).lower() not in known:
            problems.append(f'"{m.group(0)}" {why}.')
    offset = 0
    for sentence in (s for s in SENTENCE.split(text) if s and s.strip()):
        offset = text.index(sentence, offset)
        masked = _mask(sentence)
        found = [(m.start(), float(m.group(2).replace(",", "")), len(m.group(2).partition(".")[2]), bool(m.group(3)), m.end()) for m in NUM.finditer(masked)]
        apart = [f.value for _, v, d, _, _ in found for f in story.facts if f.half == "apart" and round(f.value, d) == v]
        for n, (at, value, decimals, percent, end) in enumerate(found):
            near = sentence[found[n - 1][4] if n else 0:found[n + 1][0] if n + 1 < len(found) else None]
            shown, periods = masked[at:end].strip(), _periods(text, offset + at, offset + end)
            before, after = masked[:at], masked[end:]
            said = _said_measure(before, after, percent)
            if value in (0, 1) and (said in (None, "games", "points") or after.startswith("-")):
                continue  # "1 more thing", "a 1-goal game"
            if said == "games" or said is None:
                if re.search(r"\b(?:last|past|previous)\s+$", before, re.I):
                    if value != story.last_games and not any(f.measure == "games" and f.value == value for f in story.facts):
                        problems.append(f"The story isn't about the last {shown} games.")
                    continue
            fits = [f for f in story.facts if round(f.value, decimals) == value]
            if not fits:
                belongs = next((f for s in elsewhere for f in s.facts if round(f.value, decimals) == value), None)
                problems.append(f"{shown} isn't in this story's facts" + (" (it's from a different candidate)." if belongs else "."))
                continue
            for keep, why in ((lambda f: _fits_measure(f, said), "it's"), (lambda f: _who(sentence, at, f, others, apart), "it's"),
                              (lambda f: _fits_when(f, sentence), "it's"), (lambda f: _fits_situation(f, sentence, text, near), "say it's"),
                              (lambda f: _fits_span(f, sentence, text, story.last_games, periods), "say it's")):
                left = [f for f in fits if keep(f)]
                if not left:
                    problems.append(f'"{sentence.strip()[:90]}": {shown} is wrong as written; {why} {_label(fits[0], story.last_games)}.')
                    break
                fits = left
            if said is None and fits and all((f.measure or "").startswith("xgoals") for f in fits) and not XG_WORDS.search(sentence):
                problems.append(f'"{sentence.strip()[:90]}": say that {shown} is {_label(fits[0], story.last_games)}.')
    problems += _backwards(text, story)
    return list(dict.fromkeys(problems))


def _backwards(text: str, story: Story) -> list[str]:
    """Odds that moved from 13% to 56%, told as 56% then 13%."""
    first = {}
    for m in NUM.finditer(_mask(text)):
        for f in story.facts:
            if f.step and m.group(3) and f.value == float(m.group(2).replace(",", "")):
                first.setdefault(f.step, m.start())
    if len(first) == 2 and first["after"] < first["before"] and not EARLIER.search(text[:first["before"]]):
        before, after = (next(f.value for f in story.facts if f.step == s) for s in ("before", "after"))
        return [f"The odds went from {before:g}% to {after:g}%, not the other way."]
    return []


def follows_up(text: str, story: Story) -> str | None:
    """
    A follow-up has to say what changed: a result from after the story was first told, put in that period, and that
    it was told before. The old record alone isn't one, nor is only how many games or shots there have been since.
    """
    fresh = [f for f in story.facts if f.span in ("since", "now") and f.measure not in ("games", "attempts", "shots", None)]
    if not fresh:
        return None
    new = any("since" in story.scores.get(_record(m.group(0)), ()) and "since" in _periods(text, m.start(), m.end())
              for m in RECORD.finditer(text))
    masked = _mask(text)
    for m in NUM.finditer(masked):
        value, decimals = float(m.group(2).replace(",", "")), len(m.group(2).partition(".")[2])
        said, periods = _said_measure(masked[:m.start()], masked[m.end():], bool(m.group(3))), _periods(text, m.start(), m.end())
        new = new or any(round(f.value, decimals) == value and _fits_measure(f, said) and (f.span in periods or f.span == "now" and not periods)
                         for f in fresh)
    if new and (SINCE.search(text) or PAST.search(text)):
        return None
    return "This is a follow-up: say when you first told it, and what the numbers have done since."
