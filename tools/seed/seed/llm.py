"""Calls to Claude for the generator, behind one small interface.

`Complete(system, user, schema) -> dict` is what every stage takes, so a unit test
passes a plain function and no test touches the network. There are two real ones,
and `complete_for` picks: `anthropic_complete` when `ANTHROPIC_API_KEY` is set —
Claude Opus 5.5 with adaptive thinking (the default — the `thinking` parameter is
omitted), an explicit effort, and structured outputs; forced `tool_choice` is not
used, it is a 400 on this model — and otherwise `claude_code_complete`, which runs
`claude -p` on the signed-in Claude Code: Opus, no tools, no settings, no MCP, the
schema as `--json-schema`, from an empty directory so no CLAUDE.md is read.
"""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
from collections.abc import Callable
from typing import Any

MODEL = "claude-opus-5-5"
MAX_TOKENS = 32000

Complete = Callable[[str, str, dict], dict]


class GenerationRefused(RuntimeError):  # noqa: N818 — reads as what happened, like the SDK's own names
    """The model declined, or stopped before its JSON was complete."""


def parse_response(message: Any) -> dict:
    """The JSON in a structured-output reply. Check the stop reason before the content."""
    if message.stop_reason == "refusal":
        details = getattr(message, "stop_details", None)
        raise GenerationRefused(f"refused ({getattr(details, 'category', None)})")
    if message.stop_reason == "max_tokens":
        raise GenerationRefused("stopped at max_tokens before the JSON was complete")
    text = next(block.text for block in message.content if block.type == "text")
    return json.loads(text)


def request_params(system: str, user: str, schema: dict, effort: str, model: str = MODEL) -> dict:
    """The Messages API parameters for one structured call — also the body of a Batch request."""
    return {
        "model": model,
        "max_tokens": MAX_TOKENS,
        "system": system,
        "messages": [{"role": "user", "content": user}],
        "output_config": {"effort": effort, "format": {"type": "json_schema", "schema": schema}},
    }


def anthropic_complete(effort: str, model: str = MODEL) -> Complete:
    import anthropic

    client = anthropic.Anthropic()

    def complete(system: str, user: str, schema: dict) -> dict:
        with client.messages.stream(
            **request_params(system, user, schema, effort, model)
        ) as stream:
            return parse_response(stream.get_final_message())

    return complete


def claude_code_args(
    system: str, user: str, schema: dict, effort: str, model: str = MODEL
) -> list[str]:
    """`claude -p` for one structured call: Opus, no tools, no settings, no MCP, nothing saved."""
    return [
        "-p", user,
        "--system-prompt", system,
        "--model", model,
        "--effort", effort,
        "--tools", "",
        "--json-schema", json.dumps(schema),
        "--output-format", "json",
        "--setting-sources", "",
        "--strict-mcp-config",
        "--no-session-persistence",
        "--max-turns", "3",
    ]  # fmt: skip


def parse_claude_output(text: str) -> dict:
    """The structured output of a `claude -p --output-format json` run, or GenerationRefused."""
    try:
        found = json.loads(text)
    except ValueError as exc:
        raise GenerationRefused(f"claude printed no JSON: {text[:200]!r}") from exc
    if not isinstance(found, dict) or found.get("is_error") is not False:
        raise GenerationRefused(
            f"claude failed: {str(found.get('result') if isinstance(found, dict) else found)[:200]}"
        )
    structured = found.get("structured_output")
    if not isinstance(structured, dict):
        raise GenerationRefused(f"no structured output: {str(found.get('result'))[:200]}")
    return structured


def _run_claude(args: list[str]) -> str:
    with tempfile.TemporaryDirectory(prefix="seed-claude-") as cwd:
        done = subprocess.run(  # noqa: S603 — fixed argv, no shell
            ["claude", *args],  # noqa: S607 — `claude` from PATH, as scripts/deliver.sh runs it
            cwd=cwd, capture_output=True, text=True, timeout=1200, check=False,
        )  # fmt: skip
    return done.stdout


def claude_code_complete(
    effort: str, run: Callable[[list[str]], str] = _run_claude, model: str = MODEL
) -> Complete:
    def complete(system: str, user: str, schema: dict) -> dict:
        return parse_claude_output(run(claude_code_args(system, user, schema, effort, model)))

    return complete


def complete_for(effort: str, model: str = MODEL) -> Complete:
    """The API when there is a key; otherwise the signed-in Claude Code."""
    if os.environ.get("ANTHROPIC_API_KEY"):
        return anthropic_complete(effort, model)
    return claude_code_complete(effort, model=model)
