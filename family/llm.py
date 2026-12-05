"""The language-model side of the money companion.

Gemini only words the answer. It is given figures this server has already worked
out, has no tools and cannot move money. Anything that goes wrong returns None,
and the caller answers from fixed rules instead.

The key comes from GEMINI_API_KEY (or GOOGLE_API_KEY), set in the environment or
in the .env file at the project root, which git ignores.
FINNEXUS_LLM=off switches the model off; FINNEXUS_LLM_MODEL picks another one.
"""

import json
import logging
import os
import re
import threading
import time
from collections import deque
from pathlib import Path

log = logging.getLogger("uvicorn.error")  # shows up in the server's own output

MODEL = "gemini-3.5-flash-lite"
BACKUP_MODEL = "gemini-3.1-flash-lite"  # tried when the first is overloaded
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
TOPICS = ("car", "expenses", "saving", "retirement", "sip", "summary", "other")

SYSTEM = """\
You are the money companion inside FinNexus, a sandbox personal finance app used in India.
All data is synthetic. The owner asks about their money and you answer in 2 to 5 short, plain sentences,
with no markdown, headings or lists.
Answer the question itself in the first sentence (yes, no, or the amount), then give the reason.
If planned goal contributions are more than what is left over each month, say so when it matters.

Everything you know about their money is in <figures>. Quote rupee amounts only if they appear there,
copied exactly as written (for example ₹1,25,000, never "1.25 lakh"). Do not add, subtract, project or
estimate new rupee amounts; if the figure needed is not there, say what is missing. When repeating an
amount from the question, use the owner's own wording.

You cannot make payments, change settings or cancel anything, so do not say or imply that you did.
Do not recommend particular investment products or promise returns. If the question is not about money,
say briefly that you can only help with their finances.

Reply in the requested language unless the question asks for another one. Write Tamil in Tamil script
and Hindi in Devanagari script; only Hinglish (Hindi mixed with English) is written in Latin letters.
Names of products, merchants and goals may stay as written.

A higher interest rate is not the same as a larger interest cost: when asked what a loan costs, use
the yearly interest figure and mention the rate as well.

Set "topic" to the subject of your answer, which decides the chart and link shown beside it. Use
"summary" for an overview and "other" when none of the topics fits."""

SCHEMA = {
    "type": "object",
    "properties": {"reply": {"type": "string"}, "topic": {"type": "string", "enum": list(TOPICS)}},
    "required": ["reply", "topic"],
    "additionalProperties": False,
}

# Caps model calls so an open demo link cannot run up the API bill; past it the rules answer.
MAX_CALLS_PER_MINUTE = 20
_recent_calls: deque[float] = deque()
_calls_lock = threading.Lock()


def _within_rate_limit() -> bool:
    now = time.monotonic()
    with _calls_lock:
        while _recent_calls and now - _recent_calls[0] > 60:
            _recent_calls.popleft()
        if len(_recent_calls) >= MAX_CALLS_PER_MINUTE:
            return False
        _recent_calls.append(now)
        return True


_AMOUNT = re.compile(r"₹\s?\d[\d,]*(?:\.\d+)?")


def _amounts(text: str) -> set[str]:
    return {a.replace(",", "").replace(" ", "").removesuffix(".00") for a in _AMOUNT.findall(text)}


def _setting(name: str) -> str | None:
    """From the environment, or else from the project's .env file."""
    if os.environ.get(name):
        return os.environ[name]
    try:
        lines = ENV_FILE.read_text(encoding="utf-8-sig").splitlines()
    except OSError:
        return None
    for line in lines:
        key, found, value = line.partition("=")
        if found and key.strip() == name:
            return value.strip().strip("\"'") or None
    return None


def ask(question: str, language: str, figures: dict) -> dict | None:
    """Return {"text", "topic", "model"}, or None if the rules should answer."""
    if os.environ.get("FINNEXUS_LLM", "").lower() == "off":
        return None
    if not _within_rate_limit():
        log.warning("companion: over %d model calls a minute; answering from rules", MAX_CALLS_PER_MINUTE)
        return None
    facts = json.dumps(figures, ensure_ascii=False)
    prompt = "\n".join(["<figures>", facts, "</figures>", "", f"Reply language: {language}", f"Question: {question}"])
    model = _setting("FINNEXUS_LLM_MODEL") or MODEL
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=_setting("GEMINI_API_KEY"),  # None lets the SDK look for GOOGLE_API_KEY
            # One attempt only: falling back to the rules beats making the owner wait.
            http_options=types.HttpOptions(retry_options=types.HttpRetryOptions(attempts=1)),
        )
        for name in dict.fromkeys((model, BACKUP_MODEL)):
            try:
                interaction = client.interactions.create(
                    model=name,
                    system_instruction=SYSTEM,
                    input=prompt,
                    response_format={"type": "text", "mime_type": "application/json", "schema": SCHEMA},
                    generation_config={"thinking_level": "low"},
                    store=False,  # do not keep the conversation on Google's side for later retrieval
                    timeout=15.0,
                )
                break
            except Exception as error:
                log.warning("companion: %s unavailable (%s: %s)", name, type(error).__name__, error)
        else:
            log.warning("companion: no model answered; answering from rules")
            return None
        if interaction.status != "completed":
            log.warning("companion: model stopped with %s; answering from rules", interaction.status)
            return None
        answer = json.loads(interaction.output_text)
        text, topic = answer["reply"].strip(), answer["topic"]
    except Exception as error:  # no package, no key, network, API or format: never break the screen
        log.warning("companion: model unavailable (%s: %s); answering from rules", type(error).__name__, error)
        return None
    # A safety net for rupee amounts only: other numbers in the reply are not checked.
    if _amounts(text) - _amounts(facts) - _amounts(question):
        log.warning("companion: reply quoted an amount that is not in the figures; answering from rules")
        return None
    if not text or topic not in TOPICS:
        return None
    return {"text": text, "topic": topic, "model": name}
