"""Per-question token & time budgets, Langfuse cost recording, and /stats averages (PP-002)."""

import asyncio
import json
import logging
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import tracing
from app.budget import BudgetExceeded, CostTracker, QuestionBudget
from app.config import Settings, get_settings
from app.dashboard import ContextBundle
from app.main import BUDGET_EXCEEDED, ChatContext, ChatRequest, IntelligenceService
from app.providers import Provider, ProviderChain
from tests.fakes import tool_call
from tests.test_tracing import FakeLangfuse

GROQ = Provider("groq", "Groq", None, "k", "openai/gpt-oss-120b")


def _usage(prompt: int, completion: int):
    return SimpleNamespace(prompt_tokens=prompt, completion_tokens=completion, total_tokens=prompt + completion)


def _usage_factory(turns, calls, *, delay: float = 0.0, clock_advance=None):
    """Fake client_factory where each turn is (content_or_tool_calls, prompt_tokens, completion_tokens)."""
    queue = list(turns)

    class Completions:
        async def create(self, **kwargs):
            calls.append(kwargs)
            if delay:
                await asyncio.sleep(delay)
            if clock_advance is not None:
                clock_advance()
            payload, prompt_tok, comp_tok = queue.pop(0)
            u = _usage(prompt_tok, comp_tok)
            if isinstance(payload, list):
                message = SimpleNamespace(content=None, tool_calls=payload)
            else:
                message = SimpleNamespace(content=payload, tool_calls=None)
            if kwargs.get("stream"):
                async def gen():
                    if message.content:
                        yield SimpleNamespace(
                            choices=[SimpleNamespace(delta=SimpleNamespace(content=message.content, tool_calls=None))],
                            usage=None,
                        )
                    if message.tool_calls:
                        yield SimpleNamespace(
                            choices=[SimpleNamespace(delta=SimpleNamespace(content=None, tool_calls=message.tool_calls))],
                            usage=None,
                        )
                    yield SimpleNamespace(choices=[], usage=u)
                return gen()
            return SimpleNamespace(choices=[SimpleNamespace(message=message)], usage=u)

    completions = Completions()
    return lambda provider: SimpleNamespace(chat=SimpleNamespace(completions=completions))


def _make_service(turns, calls, *, max_tokens=20000, max_seconds=30.0, clock=None, delay=0.0, clock_advance=None):
    chain = ProviderChain([GROQ], client_factory=_usage_factory(turns, calls, delay=delay, clock_advance=clock_advance))
    settings = Settings(
        "https://dashboard.test",
        [],
        providers=[GROQ],
        max_question_tokens=max_tokens,
        max_question_seconds=max_seconds,
    )
    svc = IntelligenceService(settings, chain=chain, clock=clock or (lambda: 0.0))

    async def no_context(context):
        return ContextBundle(facts={}, evidence=[])
    svc.context_for = no_context
    return svc


def _req(msg="Who leads in goals?"):
    return ChatRequest(message=msg, context=ChatContext(page="standings"))


class TestQuestionBudgetUnit:
    def test_tracks_tokens_and_time_and_detects_token_cap(self):
        now = [100.0]
        budget = QuestionBudget(max_tokens=500, max_seconds=10.0, clock=lambda: now[0])
        budget.record_usage(_usage(300, 50))
        budget.record_usage(None)
        now[0] += 1.25
        assert budget.total_tokens == 350
        assert budget.elapsed_ms() == 1250
        assert budget.remaining_seconds() == pytest.approx(8.75)
        assert budget.exceeded() is None

        budget.record_usage({"input": 100, "output": 60})
        assert budget.exceeded() == "tokens"
        with pytest.raises(BudgetExceeded) as exc:
            budget.check()
        assert exc.value.reason == "tokens"
        meta = budget.to_metadata()
        assert meta["total_tokens"] == 510
        assert meta["budget_exceeded"] is True
        assert meta["budget_reason"] == "tokens"

    def test_detects_time_cap_and_allows_disabled_caps(self):
        now = [10.0]
        budget = QuestionBudget(max_tokens=0, max_seconds=5.0, clock=lambda: now[0])
        budget.record_usage(_usage(99999, 99999))
        assert budget.exceeded() is None
        now[0] += 5.1
        with pytest.raises(BudgetExceeded) as exc:
            budget.check()
        assert exc.value.reason == "time"

        unlimited = QuestionBudget(max_tokens=0, max_seconds=0.0, clock=lambda: now[0])
        assert unlimited.remaining_seconds() is None
        assert unlimited.exceeded() is None


class TestCostTrackerUnit:
    def test_empty_and_averaged_summary(self):
        tracker = CostTracker()
        empty = tracker.summary(20000, 30.0)
        assert empty["questions"] == 0
        assert empty["avg_tokens"] == 0.0
        assert empty["avg_elapsed_ms"] == 0.0

        now = [0.0]
        b1 = QuestionBudget(20000, 30.0, clock=lambda: now[0])
        b1.record_usage(_usage(1000, 100))
        now[0] += 1.5
        tracker.record(b1)

        b2 = QuestionBudget(20000, 30.0, clock=lambda: now[0])
        b2.record_usage(_usage(3000, 300))
        b2.mark_exceeded("tokens")
        now[0] += 2.5
        tracker.record(b2)
        tracker.record_cache_hit()

        summary = tracker.summary(20000, 30.0)
        assert summary["questions"] == 2
        assert summary["budget_exceeded"] == 1
        assert summary["cache_hits"] == 1
        assert summary["total_tokens"] == 4400
        assert summary["avg_prompt_tokens"] == 2000.0
        assert summary["avg_completion_tokens"] == 200.0
        assert summary["avg_tokens"] == 2200.0
        assert summary["avg_elapsed_ms"] == 2000.0
        assert summary["budget"] == {"max_tokens": 20000, "max_seconds": 30.0}


@pytest.mark.asyncio
class TestQuestionCostAndBudget:
    async def test_answer_records_tokens_and_time_in_langfuse_logs_and_stats(self, monkeypatch, caplog):
        fake_lf = FakeLangfuse()
        tracing.configure(client=fake_lf)
        caplog.set_level(logging.INFO, logger="app.usage")

        now = [50.0]
        calls = []
        turns = [
            ([tool_call("get_leaders", '{"category":"goals"}')], 3600, 20),
            ("Ovechkin leads with 9.", 3900, 50),
        ]
        svc = _make_service(turns, calls, clock=lambda: now[0], clock_advance=lambda: now.__setitem__(0, now[0] + 1.2))

        async def leaders(self, name, arguments):
            now[0] += 0.6
            return json.dumps({"leaders": [{"name": "Alex Ovechkin", "goals": 9}]})
        monkeypatch.setattr("app.main.ToolRunner.run", leaders)

        response = await svc.answer(_req())
        assert response.answer == "Ovechkin leads with 9."

        # Root trace records total tokens and elapsed time
        (trace,) = fake_lf.traces
        meta = trace.fields["metadata"]
        assert meta["prompt_tokens"] == 7500
        assert meta["completion_tokens"] == 70
        assert meta["total_tokens"] == 7570
        assert meta["elapsed_ms"] == 3000
        assert meta["rounds"] == 2
        assert meta["model_calls"] == 2
        assert meta["tool_calls"] == 1
        assert meta["budget_exceeded"] is False

        # Child generation spans still carry Langfuse usage_details (including total)
        gens = [c for c in trace.children if c.as_type == "generation"]
        assert gens[0].fields["usage_details"] == {"input": 3600, "output": 20, "total": 3620}
        assert gens[1].fields["usage_details"] == {"input": 3900, "output": 50, "total": 3950}

        # Rolling stats reflect the question
        summary = svc.stats.summary(20000, 30.0)
        assert summary["questions"] == 1
        assert summary["avg_tokens"] == 7570.0
        assert summary["avg_elapsed_ms"] == 3000.0

        # Per-question log line was written
        question_logs = [r.getMessage() for r in caplog.records if r.getMessage().startswith("AI question:")]
        assert len(question_logs) == 1
        assert "total=7570" in question_logs[0] and "elapsed_ms=3000" in question_logs[0]

    async def test_token_budget_stops_runaway_question_cleanly_in_chat_and_stream(self, monkeypatch):
        fake_lf = FakeLangfuse()
        tracing.configure(client=fake_lf)

        tool_ran = []

        async def should_not_run(self, name, arguments):
            tool_ran.append(name)
            return "{}"
        monkeypatch.setattr("app.main.ToolRunner.run", should_not_run)

        # Non-streaming /chat
        calls = []
        turns = [([tool_call("get_leaders", '{"category":"goals"}')], 450, 100)]
        svc = _make_service(turns, calls, max_tokens=500)
        result = await svc.answer(_req("Runaway question?"))
        assert result.answer == BUDGET_EXCEEDED
        assert result.model is None
        assert tool_ran == []
        assert len(calls) == 1
        # Must not be cached
        assert svc._cached(_req("Runaway question?"), 180) is None

        trace = fake_lf.traces[-1]
        assert trace.fields["level"] == "WARNING"
        assert trace.fields["status_message"] == "budget exceeded: tokens"
        assert trace.fields["metadata"]["budget_exceeded"] is True
        assert trace.fields["metadata"]["total_tokens"] == 550
        assert svc.stats.budget_exceeded == 1

        # Streaming /chat/stream
        stream_calls = []
        stream_turns = [([tool_call("get_leaders", '{"category":"goals"}')], 450, 100)]
        stream_svc = _make_service(stream_turns, stream_calls, max_tokens=500)
        events = [json.loads(e[6:]) async for e in stream_svc.answer_stream(_req("Runaway stream?"))]
        assert events == [{"type": "error", "message": BUDGET_EXCEEDED}]
        assert tool_ran == []
        assert stream_svc.stats.budget_exceeded == 1

    async def test_time_budget_stops_slow_provider_cleanly(self):
        fake_lf = FakeLangfuse()
        tracing.configure(client=fake_lf)

        calls = []
        svc = _make_service([("Too slow.", 100, 10)], calls, max_seconds=0.05, delay=0.5, clock=asyncio.get_event_loop().time)
        events = [json.loads(e[6:]) async for e in svc.answer_stream(_req("Slow?"))]
        assert events == [{"type": "error", "message": BUDGET_EXCEEDED}]
        trace = fake_lf.traces[-1]
        assert trace.fields["level"] == "WARNING"
        assert trace.fields["status_message"] == "budget exceeded: time"
        assert trace.fields["metadata"]["budget_reason"] == "time"

    async def test_final_answer_is_kept_even_if_it_crosses_token_cap(self):
        calls = []
        svc = _make_service([("Short final answer.", 480, 40)], calls, max_tokens=500)
        result = await svc.answer(_req())
        assert result.answer == "Short final answer."
        assert svc.stats.budget_exceeded == 0
        assert svc.stats.questions == 1


def test_stats_endpoint_shows_average_cost_per_question(monkeypatch):
    import app.main as main

    monkeypatch.setenv("GROQ_API_KEY", "k")
    monkeypatch.setenv("AI_MAX_QUESTION_TOKENS", "15000")
    monkeypatch.setenv("AI_MAX_QUESTION_SECONDS", "25")

    assert get_settings().max_question_tokens == 15000
    assert get_settings().max_question_seconds == 25.0

    with TestClient(main.app) as client:
        now = [0.0]
        calls = []
        turns = [("Answer one.", 1000, 100), ("Answer two.", 2000, 200)]
        svc = _make_service(
            turns,
            calls,
            max_tokens=15000,
            max_seconds=25.0,
            clock=lambda: now[0],
            clock_advance=lambda: now.__setitem__(0, now[0] + 1.5),
        )
        client.app.state.intelligence = svc

        r0 = client.get("/stats")
        assert r0.status_code == 200
        assert r0.json()["questions"] == 0

        assert client.post("/chat", json={"message": "Q1", "context": {"page": "standings"}}).status_code == 200
        assert client.post("/chat", json={"message": "Q1", "context": {"page": "standings"}}).status_code == 200  # cache hit
        assert client.post("/chat", json={"message": "Q2", "context": {"page": "standings"}}).status_code == 200

        body = client.get("/stats").json()
        assert body["questions"] == 2
        assert body["cache_hits"] == 1
        assert body["budget_exceeded"] == 0
        assert body["total_tokens"] == 3300
        assert body["avg_tokens"] == 1650.0
        assert body["avg_elapsed_ms"] == 1500.0
        assert body["budget"] == {"max_tokens": 15000, "max_seconds": 25.0}
