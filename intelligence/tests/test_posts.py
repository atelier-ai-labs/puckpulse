import pytest

from app import posts
from app.posts import check_post, draft_post, expanded_initials, parse
from app.providers import Provider, ProviderChain
from tests.fakes import fake_factory, tool_call

CANDIDATES = [
    {"id": "swing", "kind": "Swing of the Night", "facts": {"game": "CBJ @ PHI", "scorer": "J. Drysdale", "when": "0:11 left in the 3rd",
                                                           "result": {"winner": "CBJ", "score": "4-3 (OT)"},
                                                           "team_win_chance_before_pct": 1, "team_win_chance_after_pct": 50}},
    {"id": "upset-2026020197", "kind": "Upset", "facts": {"winner_pregame_win_chance_pct": 34, "result": {"winner": "VAN", "score": "6-5 (OT)"}}},
]
SOURCES = str(CANDIDATES)
GOOD = ("PICK: swing\n"
        "X: J. Drysdale tied it with 0:11 left, moving PuckPulse's win probability for PHI from 1% to 50%. CBJ still won 4-3 in OT.\n"
        "REDDIT: J. Drysdale ties it with 11 seconds left, but CBJ wins in OT")
check = check_post({"swing", "upset-2026020197"})


def test_parse_reads_the_three_lines():
    assert parse(GOOD)["pick"] == "swing" and parse(GOOD)["reddit"].endswith("wins in OT")
    assert parse("Here's my pick: swing") is None


class TestCheck:
    def test_a_grounded_draft_passes(self):
        assert check(GOOD, SOURCES) == []

    def test_the_pick_must_be_a_candidate(self):
        assert check(GOOD.replace("PICK: swing", "PICK: odds-FLA"), SOURCES) == ["PICK must be one of: swing, upset-2026020197."]

    def test_length_limits(self):
        long = GOOD.replace("CBJ still won", "CBJ still won " + "x" * posts.X_MAX)
        assert any("X post" in p for p in check(long, SOURCES))

    def test_a_first_name_the_facts_dont_give_is_caught(self):
        guessed = GOOD.replace("X: J. Drysdale", "X: Jamie Drysdale")
        assert any("Jamie Drysdale" in p for p in check(guessed, SOURCES))
        assert check(guessed, SOURCES + " Jamie Drysdale") == []  # found by a tool: fine

    def test_hashtags_tips_and_made_up_numbers(self):
        assert "No hashtags." in check(GOOD.replace("in OT.", "in OT. #NHL"), SOURCES)
        assert any("lock" in p for p in check(GOOD.replace("in OT.", "in OT. CBJ is a lock."), SOURCES))
        assert any("7" in p for p in check(GOOD.replace("in OT.", "in OT, their 7th straight."), SOURCES))


def test_expanded_initials_only_flags_guesses():
    assert expanded_initials("Jamie Drysdale tied it", "J. Drysdale") == ["Jamie Drysdale"]
    assert expanded_initials("J. Drysdale tied it, Jack Hughes too", "J. Drysdale") == []


def chain(turns, calls):
    return ProviderChain([Provider("groq", "Groq", None, "k", "m")], client_factory=fake_factory({"groq": turns}, calls))


class Runner:
    async def run(self, name, arguments):
        return '{"scoring":"J. Drysdale (3) 19:49 3rd"}'


@pytest.mark.asyncio
async def test_the_agent_may_look_up_color_then_drafts():
    calls = []
    turns = ([tool_call("get_game", '{"team":"PHI","opponent":"CBJ"}')], GOOD)
    post, draft = await draft_post(chain(turns, calls), Runner(), "2026-10-27", CANDIDATES)
    assert post["pick"] == "swing" and draft.tools == ['get_game({"team":"PHI","opponent":"CBJ"})']
    assert {t["function"]["name"] for t in calls[0][1]["tools"]} == set(posts.POST_TOOL_NAMES)
    assert '"id":"upset-2026020197"' in calls[0][1]["messages"][1]["content"]


@pytest.mark.asyncio
async def test_no_draft_when_the_rewrite_fails_too():
    post, draft = await draft_post(chain(("PICK: odds-FLA\nX: x\nREDDIT: r", "PICK: odds-FLA\nX: x\nREDDIT: r"), []),
                                   Runner(), "2026-10-27", CANDIDATES)
    assert post is None and draft.problems


HISTORY = [
    {"day": "2026-10-29", "story": "Swing of the Night", "passed_over": ["Upset"], "draft": "Long draft with 7 numbers.",
     "outcome": "edited", "posted": "Short one."},
    {"day": "2026-10-30", "story": "Upset", "draft": "Upset draft.", "outcome": "skipped"},
]


def test_learned_shows_the_owners_words_and_never_the_drafts():
    old = "islanders pull off another one lol V. Eklund scored with 0:03 left in the 3rd to ties it for NYI"
    text = posts.learned([*HISTORY, {"day": "2026-11-25", "story": "Swing of the Night", "passed_over": [], "draft": old,
                                     "outcome": "edited", "posted": old.replace("islanders pull off another one lol",
                                                                                "shoulda been a penguin, not theirs")}])
    assert "Posted by kind of story: Swing of the Night 2 of 2; Upset 0 of 1." in text
    assert '- 2026-11-25: "shoulda been a penguin, not theirs"' in text
    assert "to ties it" not in text and "Upset draft." not in text
    assert posts.learned([]) == ""


def test_a_recycled_sentence_is_sent_back():
    past = [{"draft": "ducks steal one. L. Carlsson scored with 6:09 left to ties it for ANA against TOR, moving the odds"}]
    assert posts.repeated("N. Roy scored with 0:41 left to ties it for ANA and won", past) is None  # 6 in a row
    assert posts.repeated("Wow. Scored with 6:09 left to ties it for BOS", past) == "scored with 6 09 left to ties"


@pytest.mark.asyncio
async def test_history_goes_in_the_instructions_not_the_sources():
    calls = []
    post, draft = await draft_post(chain((GOOD,), calls), Runner(), "2026-10-27", CANDIDATES, HISTORY)
    system, prompt = calls[0][1]["messages"][0]["content"], calls[0][1]["messages"][1]["content"]
    assert "Swing of the Night 1 of 1" in system and "Swing of the Night 1 of 1" not in prompt
    # A number only in a past post isn't a source for tonight's.
    assert any("7" in p for p in check(GOOD.replace("from 1% to 50%", "from 7% to 50%"), SOURCES))


KINGS = [{"id": "odds-LAK", "kind": "Playoff odds move", "facts": {"team": "LAK", "playoff_odds_before_pct": 45,
                                                                   "playoff_odds_after_pct": 50, "in_playoff_spot_now": False,
                                                                   "points": 30, "games_played": 29}}]


class TestPlayoffSpot:
    """2026-12-09: "kings back in a playoff spot! 👑 LAK saw its playoff odds jump from 45% to 50%", while the Kings
    were outside the spots. Odds are a chance, not a place."""
    def post(self, x, reddit="Kings' playoff odds climb to 50%", facts=None):
        cands = [{**KINGS[0], "facts": {**KINGS[0]["facts"], **(facts or {})}}]
        return check_post(cands)(f"PICK: odds-LAK\nX: {x}\nREDDIT: {reddit}", str(cands))

    def test_the_real_draft_is_caught(self):
        problems = self.post("kings back in a playoff spot! 👑\n\nLAK saw its playoff odds jump from 45% to 50%",
                             "Kings back in a playoff spot after last night's action")
        assert any("isn't in a playoff spot" in p for p in problems)

    def test_odds_alone_pass(self):
        assert self.post("LAK's playoff odds jumped from 45% to 50% last night") == []

    def test_saying_they_are_still_outside_passes(self):
        assert self.post("LAK is still outside a playoff spot, but its odds jumped from 45% to 50%") == []

    def test_a_team_really_in_a_spot_can_say_so(self):
        assert self.post("LAK is back in a playoff spot, odds up from 45% to 50%", facts={"in_playoff_spot_now": True}) == []
        assert any("is in a playoff spot" in p for p in
                   self.post("LAK fell out of a playoff spot", facts={"in_playoff_spot_now": True}))

    def test_a_story_without_standings_cant_claim_a_spot(self):
        cands = [{**KINGS[0], "facts": {"team": "LAK", "playoff_odds_before_pct": 45, "playoff_odds_after_pct": 50}}]
        problems = check_post(cands)("PICK: odds-LAK\nX: LAK grabs a wild card spot\nREDDIT: LAK odds up", str(cands))
        assert any("don't say who's in a playoff spot" in p for p in problems)


class TestOutcome:
    """outcome_problem: a line that says the winner lost or the loser won (2026-12-17, "tampa almost had that one")."""
    TBL_WON = {"result": {"winner": "TBL", "loser": "CGY", "score": "4-3 (OT)"}}

    @pytest.mark.parametrize("text", [
        "tampa almost had that one. wow",
        "bolts blew it",
        "Calgary takes it in OT",
        "flames stealing one in tampa",
        "CGY wins it in OT",
    ])
    def test_wrong_results_are_caught(self, text):
        assert posts.outcome_problem(text, self.TBL_WON)

    @pytest.mark.parametrize("text", [
        "calgary almost had that one",
        "tampa stealing one late",
        "Cirelli ties it with under a minute left as Tampa Bay takes it in OT against Calgary",
        "A. Cirelli scored with 0:56 left in the 3rd, moving PuckPulse's live win probability from 7% to 58%. TBL took the game 4-3 (OT)",
        "Calgary ties it late, Tampa takes it in OT",
        "too bad Calgary lost",  # both kinds of word: left to the review
    ])
    def test_right_results_pass(self, text):
        assert posts.outcome_problem(text, self.TBL_WON) is None

    def test_st_louis_is_one_name(self):
        assert posts.outcome_problem("St. Louis stealing another one from EDM",
                                     {"result": {"winner": "STL", "loser": "EDM"}}) is None

    def test_the_real_draft_is_caught_in_check_post(self):
        cands = [{"id": "swing", "facts": {"team": "TBL", **self.TBL_WON}}]
        text = ("PICK: swing\nX: tampa almost had that one. wow\n\nTBL took the game 4-3 (OT)\n"
                "REDDIT: Tampa Bay takes it in OT against Calgary")
        assert any("says TBL lost" in p for p in check_post(cands)(text, str(cands)))


def review_chain(reply):
    return ProviderChain([Provider("groq", "Groq", None, "k", "m")], client_factory=fake_factory({"groq": reply}, []))


TBL_CANDS = [{"id": "swing", "facts": {"team": "TBL", "result": {"winner": "TBL", "loser": "CGY", "score": "4-3 (OT)"}}}]
BOLTS_LOST = "PICK: swing\nX: bolts couldn't hang on. TBL took the game 4-3 (OT)\nREDDIT: Tampa takes it in OT"


@pytest.mark.asyncio
async def test_the_review_reads_who_won_and_code_compares():
    said = ('{"results": [{"quote": "bolts couldn\'t hang on", "team": "TBL", "result": "lost"},'
            ' {"quote": "Tampa takes it in OT", "team": "TBL", "result": "won"}]}')
    found = await posts.review_post(review_chain(said), TBL_CANDS)(BOLTS_LOST, "")
    assert len(found) == 1 and found[0].startswith('"bolts couldn\'t hang on" says TBL lost, but TBL won')


@pytest.mark.asyncio
async def test_the_review_ignores_quotes_the_post_doesnt_have_and_right_results():
    said = ('{"results": [{"quote": "calgary stole it", "team": "CGY", "result": "won"},'
            ' {"quote": "TBL took the game", "team": "TBL", "result": "won"}]}')
    assert await posts.review_post(review_chain(said), TBL_CANDS)(BOLTS_LOST, "") == []


@pytest.mark.asyncio
async def test_a_failed_or_unreadable_review_never_loses_the_draft():
    for reply in ("I think it's fine!", RuntimeError("down"), '{"results": "TBL won"}'):
        assert await posts.review_post(review_chain(reply), TBL_CANDS)(BOLTS_LOST, "") == []


@pytest.mark.asyncio
async def test_a_review_finding_gets_one_rewrite():
    calls = []
    fixed = BOLTS_LOST.replace("bolts couldn't hang on", "bolts get it done")
    turns = (BOLTS_LOST, '{"results": [{"quote": "bolts couldn\'t hang on", "team": "TBL", "result": "lost"}]}',
             fixed, '{"results": [{"quote": "bolts get it done", "team": "TBL", "result": "won"}]}')
    post, draft = await draft_post(chain(turns, calls), Runner(), "2026-12-17", TBL_CANDS)
    assert post["x"] == parse(fixed)["x"] and "says TBL lost" in draft.first_problems[0]
    assert "says TBL lost" in calls[2][1]["messages"][-1]["content"]  # the rewrite was told what the review found


CARRIER = [{"id": "cold-8477478", "kind": "Cold finisher", "facts": {"player": "William Carrier", "team": "CAR",
            "goals_5_on_5": 2, "expected_goals_5_on_5": 9.4}}]


def carrier(x):
    return check_post(CARRIER)(f"PICK: cold-8477478\nX: {x}\nREDDIT: William Carrier has 2 goals on 9.4 expected", str(CARRIER))


def test_a_team_the_story_isnt_about_is_caught():
    assert carrier("Carolina keeps getting Carrier chances worth 9.4 goals. He has 2.") == []
    assert any("isn't about Panthers" in p for p in carrier("The Panthers keep feeding Carrier. He has 2 goals."))
    assert carrier("The stars and the kings of this list can wait. He has 2 goals.") == []  # words, not teams


@pytest.mark.parametrize("claim", ["He's due for a goal.", "The unluckiest man in hockey.", "Regression is coming."])
def test_a_finishing_gap_doesnt_say_why(claim):
    assert any("claims why it happened" in p for p in carrier(f"2 goals on 9.4 expected. {claim}"))


def test_the_team_a_line_only_played_isnt_its_subject():
    facts = {"result": {"winner": "CBJ", "loser": "TBL", "score": "3-2 (SO)"}}
    assert posts.outcome_problem("Columbus had a 38% chance. Against Tampa Bay and still won", facts) is None
    assert posts.outcome_problem("38% against the Lightning and somehow won 3-2", facts) is None
    assert "TBL won" in posts.outcome_problem("Tampa Bay won it in Columbus", facts)


UPSET_ONLY = [CANDIDATES[1]]


@pytest.mark.asyncio
async def test_passing_on_a_night_is_an_answer_not_a_failed_draft():
    calls = []
    post, draft = await draft_post(chain(("PICK: none\nWHY: Every story was routine.",), calls), Runner(), "2026-10-27", UPSET_ONLY)
    assert post == {"pick": None, "x": None, "reddit": None, "why": "Every story was routine."}
    assert len(calls) == 1 and draft.problems == [] and draft.first_problems == []  # no rewrite, no review


@pytest.mark.asyncio
async def test_she_may_pass_instead_of_fixing_a_draft():
    turns = ("PICK: upset-2026020197\nX: VAN won 9-5.\nREDDIT: VAN wins", "PICK: none\nWHY: Nothing here.")
    post, draft = await draft_post(chain(turns, []), Runner(), "2026-10-27", UPSET_ONLY)
    assert post["pick"] is None and draft.first_problems and not draft.problems


@pytest.mark.asyncio
@pytest.mark.parametrize("why", ["", "Nobody scored more than 7.", "x" * 200, "No lock tonight."])
async def test_a_bad_reason_doesnt_cost_the_pass(why):
    post, _ = await draft_post(chain((f"PICK: none\nWHY: {why}",), []), Runner(), "2026-10-27", UPSET_ONLY)
    assert post["pick"] is None and post["why"] == ""


def test_only_the_latest_of_the_owners_words_are_shown():
    days = [{"day": f"2026-11-{i:02d}", "story": "Upset", "draft": "d", "outcome": "edited", "posted": f"d reaction number {i}"}
            for i in range(1, 21)]
    text = posts.learned(days)
    assert "2026-11-20" in text and "2026-11-11" in text and "2026-11-10" not in text and "Upset 20 of 20" in text


@pytest.mark.parametrize("facts, ok", [({}, False), ({"played_last_night": True}, False), ({"played_last_night": False}, True)])
def test_only_a_team_without_a_game_can_be_idle(facts, ok):
    """2026-12-27: "The Blues dropped to 41% playoff odds without even playing a game", and nothing in the facts said so."""
    cands = [{**KINGS[0], "facts": {**KINGS[0]["facts"], **facts}}]
    found = check_post(cands)("PICK: odds-LAK\nX: LAK rose to 50% playoff odds without even playing a game\nREDDIT: LAK's odds rise", str(cands))
    assert (found == []) is ok
