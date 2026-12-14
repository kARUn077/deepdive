from functools import lru_cache

from langchain_core.rate_limiters import InMemoryRateLimiter
from langchain_core.runnables import Runnable
from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings

from . import config

# The free tier allows only a few requests per minute: allow a short burst, then pace.
_limiter = InMemoryRateLimiter(requests_per_second=0.2, max_bucket_size=4, check_every_n_seconds=0.1)


@lru_cache
def chat_model(model: str = config.FAST_MODEL) -> ChatGoogleGenerativeAI:
    # Few retries here: when a model is overloaded, switching to another works better.
    return ChatGoogleGenerativeAI(model=model, max_retries=2, timeout=90, rate_limiter=_limiter)


def _chain(names: list[str], schema: type | None) -> Runnable:
    """Try each model in turn, so a busy model or a used-up quota does not fail the job."""
    models = [chat_model(name) for name in names]
    if schema:
        models = [m.with_structured_output(schema) for m in models]
    # A second pass over the list rides out short spikes of demand.
    return models[0].with_fallbacks(models[1:]).with_retry(stop_after_attempt=2)


def fast_model(schema: type | None = None) -> Runnable:
    return _chain([config.FAST_MODEL, *config.BACKUP_MODELS], schema)


def writer_model(schema: type | None = None) -> Runnable:
    return _chain([config.WRITER_MODEL, config.FAST_MODEL, *config.BACKUP_MODELS], schema)


@lru_cache
def embeddings() -> GoogleGenerativeAIEmbeddings:
    return GoogleGenerativeAIEmbeddings(model=config.EMBED_MODEL)
