"""
Per-question token and time budgets, plus rolling cost averages.

Every chat question gets a QuestionBudget that counts tokens across all model
calls (including retries and fallbacks) and wall-clock time. If a question goes
over budget before finishing, it raises BudgetExceeded so the agent stops
cleanly instead of burning free-tier quota or hanging.

CostTracker keeps running totals for the service so GET /stats can show the
average tokens and latency per question.
"""

import time
from typing import Literal

BudgetReason = Literal["tokens", "time"]


class BudgetExceeded(Exception):
    """A question went over its token or time budget."""

    def __init__(self, reason: BudgetReason, budget: "QuestionBudget"):
        self.reason = reason
        self.budget = budget
        if reason == "tokens":
            detail = f"Token budget exceeded ({budget.total_tokens}/{budget.max_tokens} tokens)"
        else:
            detail = f"Time budget exceeded ({budget.elapsed_seconds():.1f}s/{budget.max_seconds:.1f}s)"
        super().__init__(detail)


class QuestionBudget:
    """Tracks tokens, time, and steps for a single question."""

    def __init__(self, max_tokens: int, max_seconds: float, clock=time.monotonic):
        self.max_tokens = max_tokens
        self.max_seconds = max_seconds
        self._clock = clock
        self.started_at = clock()
        self.prompt_tokens = 0
        self.completion_tokens = 0
        self.model_calls = 0
        self.tool_calls = 0
        self.rounds = 0
        self.exceeded_reason: BudgetReason | None = None

    @property
    def total_tokens(self) -> int:
        return self.prompt_tokens + self.completion_tokens

    def elapsed_seconds(self) -> float:
        return max(0.0, self._clock() - self.started_at)

    def elapsed_ms(self) -> int:
        return round(self.elapsed_seconds() * 1000)

    def remaining_seconds(self) -> float | None:
        if self.max_seconds <= 0:
            return None
        return max(0.0, self.max_seconds - self.elapsed_seconds())

    def record_usage(self, usage) -> None:
        """Add tokens from an OpenAI usage object or a {input, output} dict."""
        if usage is None:
            return
        if isinstance(usage, dict):
            prompt = usage.get("prompt_tokens") or usage.get("input") or 0
            completion = usage.get("completion_tokens") or usage.get("output") or 0
        else:
            prompt = getattr(usage, "prompt_tokens", None) or 0
            completion = getattr(usage, "completion_tokens", None) or 0
        self.prompt_tokens += int(prompt)
        self.completion_tokens += int(completion)

    def record_model_call(self) -> None:
        self.model_calls += 1

    def record_tool_calls(self, count: int) -> None:
        self.tool_calls += count

    def exceeded(self) -> BudgetReason | None:
        if self.exceeded_reason is not None:
            return self.exceeded_reason
        if self.max_tokens > 0 and self.total_tokens >= self.max_tokens:
            return "tokens"
        if self.max_seconds > 0 and self.elapsed_seconds() >= self.max_seconds:
            return "time"
        return None

    def check(self) -> None:
        reason = self.exceeded()
        if reason is not None:
            self.exceeded_reason = reason
            raise BudgetExceeded(reason, self)

    def mark_exceeded(self, reason: BudgetReason) -> BudgetExceeded:
        self.exceeded_reason = reason
        return BudgetExceeded(reason, self)

    def to_metadata(self) -> dict:
        data = {
            "prompt_tokens": self.prompt_tokens,
            "completion_tokens": self.completion_tokens,
            "total_tokens": self.total_tokens,
            "elapsed_ms": self.elapsed_ms(),
            "rounds": self.rounds,
            "model_calls": self.model_calls,
            "tool_calls": self.tool_calls,
            "token_budget": self.max_tokens,
            "time_budget_seconds": self.max_seconds,
            "budget_exceeded": self.exceeded_reason is not None,
        }
        if self.exceeded_reason is not None:
            data["budget_reason"] = self.exceeded_reason
        return data


class CostTracker:
    """Running totals and averages across answered questions."""

    def __init__(self):
        self.questions = 0
        self.budget_exceeded = 0
        self.cache_hits = 0
        self.total_prompt_tokens = 0
        self.total_completion_tokens = 0
        self.total_elapsed_ms = 0

    def record(self, budget: QuestionBudget) -> None:
        self.questions += 1
        if budget.exceeded_reason is not None:
            self.budget_exceeded += 1
        self.total_prompt_tokens += budget.prompt_tokens
        self.total_completion_tokens += budget.completion_tokens
        self.total_elapsed_ms += budget.elapsed_ms()

    def record_cache_hit(self) -> None:
        self.cache_hits += 1

    def summary(self, max_tokens: int, max_seconds: float) -> dict:
        total_tokens = self.total_prompt_tokens + self.total_completion_tokens
        n = self.questions
        return {
            "questions": n,
            "budget_exceeded": self.budget_exceeded,
            "cache_hits": self.cache_hits,
            "total_prompt_tokens": self.total_prompt_tokens,
            "total_completion_tokens": self.total_completion_tokens,
            "total_tokens": total_tokens,
            "avg_prompt_tokens": round(self.total_prompt_tokens / n, 1) if n else 0.0,
            "avg_completion_tokens": round(self.total_completion_tokens / n, 1) if n else 0.0,
            "avg_tokens": round(total_tokens / n, 1) if n else 0.0,
            "avg_elapsed_ms": round(self.total_elapsed_ms / n, 1) if n else 0.0,
            "budget": {
                "max_tokens": max_tokens,
                "max_seconds": max_seconds,
            },
        }
