from dataclasses import dataclass, field
import os

from .providers import Provider, providers_from_env


@dataclass(frozen=True)
class Settings:
    dashboard_api_url: str
    allowed_origins: list[str]
    providers: list[Provider] = field(default_factory=list)
    max_output_tokens: int = 600
    max_context_chars: int = 24000
    max_question_tokens: int = 20000
    max_question_seconds: float = 30.0
    post_providers: list[Provider] = field(default_factory=list)  # who writes the daily post, before `providers`
    digest_token: str = ""  # shared secret: only the daily job may ask for a digest


def _env(name: str, legacy: str, default: str) -> str:
    """New AI_* name first, then the old OPENAI_* one, so existing deploys keep working."""
    return os.getenv(name) or os.getenv(legacy) or default


# The morning post is one call a day, so it can use a bigger, slower free model than the chat: in the 2026-12-27
# voice trial Flash-Lite could state the facts but not be funny about them.
DEFAULT_POST_WRITER = "gemini:gemini-3.7-flash,gemini:gemini-3.6-flash"  # 20 free requests a day each; a post takes 2 to 4

DEFAULT_ALLOWED_ORIGINS = (
    "https://puckpulse.io,"
    "https://www.puckpulse.io,"
    "https://ashy-sky-01e4eba1e.7.azurestaticapps.net,"
    "http://localhost:5173"
)


def get_settings() -> Settings:
    origins = os.getenv("ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS)
    return Settings(
        dashboard_api_url=os.getenv(
            "NHL_DASHBOARD_API_URL",
            "https://nhl-dashboard-api.bravecoast-a5240643.westus2.azurecontainerapps.io",
        ).rstrip("/"),
        allowed_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
        providers=providers_from_env(),
        max_output_tokens=int(_env("AI_MAX_OUTPUT_TOKENS", "OPENAI_MAX_OUTPUT_TOKENS", "600")),
        max_context_chars=int(_env("AI_MAX_CONTEXT_CHARS", "OPENAI_MAX_CONTEXT_CHARS", "24000")),
        max_question_tokens=int(os.getenv("AI_MAX_QUESTION_TOKENS") or "20000"),
        max_question_seconds=float(os.getenv("AI_MAX_QUESTION_SECONDS") or "30"),
        post_providers=providers_from_env({**os.environ, "AI_PROVIDERS": os.getenv("AI_POST_WRITER") or DEFAULT_POST_WRITER}),
        digest_token=os.getenv("DIGEST_TOKEN", ""),
    )
