"""post_claims: a number in a post has to mean what its story says it means."""

import json

import pytest

from app import post_claims
from app.posts import check_post
from tests.post_claim_cases import BAD, GOOD, RIGHT_TIME, STORIES, WRONG_TIME


def problems(pick, post, *lookups, title="A look at the numbers"):
    sources = "\n".join(["Candidate stories (JSON): " + json.dumps(STORIES), *lookups])
    return check_post(STORIES)(f"PICK: {pick}\nX: {post}\nREDDIT: {title}", sources)


@pytest.mark.parametrize("case", BAD, ids=lambda c: c[1][:60])
def test_a_wrong_claim_is_sent_back(case):
    assert problems(*case)


@pytest.mark.parametrize("case", GOOD, ids=lambda c: c[1][:60])
def test_a_right_one_passes(case):
    assert problems(*case) == []


def test_the_writer_is_told_what_the_number_really_is():
    said, = problems("cold-1", "William Carrier has 93 goals at 5-on-5 this season.")
    assert "93 is wrong as written; it's Carrier's unblocked shot attempts at 5-on-5 this season." in said
    assert "it's from a different candidate" in problems("cold-1", "William Carrier has 14 goals at 5-on-5 this season.")[0]


def test_the_title_is_held_to_the_same_facts():
    assert problems("cold-1", "Carrier has 2 goals at 5-on-5 this season.", title="Carrier has 14 goals at 5-on-5 this season")


def test_a_lookup_only_counts_when_its_about_the_story():
    story = post_claims.story_of(STORIES[0], ['{"name":"Connor McDavid","team":"Edmonton Oilers","this_season":{"g":31}}', "not json"])
    assert story.players == {"carrier"} and 31 not in {f.value for f in story.facts}


def test_another_season_is_never_this_season():
    lookup = ('{"name":"William Carrier","team":"Carolina Hurricanes","this_season":{"g":3},'
              '"recent_seasons":[{"season":"2022-23","g":16}]}')
    assert problems("cold-1", "William Carrier has 16 goals this season.", lookup)


@pytest.mark.parametrize("case", WRONG_TIME, ids=lambda c: c[1][:60])
def test_a_follow_up_keeps_each_number_in_its_own_time(case):
    assert problems(*case)


@pytest.mark.parametrize("case", RIGHT_TIME, ids=lambda c: c[1][:60])
def test_a_follow_up_told_in_order_passes(case):
    assert problems(*case) == []


def test_the_old_record_alone_isnt_a_follow_up():
    said, = problems("update-STL", "The Blues were 7-3 when I told you about them on Dec 8.")
    assert said.startswith("This is a follow-up")
    said = problems("update-STL", "On Dec 8 the Blues were 4-8. They're 7-3 since.")
    assert "4-8 is their record since then: say so, next to it." in said
