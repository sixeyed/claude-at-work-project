"""Calls to Claude through Claude Code: the `claude -p` arguments, and reading its JSON result."""

from __future__ import annotations

import json

import pytest
from seed.llm import GenerationRefused, claude_code_args, claude_code_complete, parse_claude_output

SCHEMA = {"type": "object", "properties": {"x": {"type": "integer"}}, "required": ["x"]}


def test_args_run_opus_headless_with_no_tools_and_the_schema():
    args = claude_code_args("be terse", "say 1", SCHEMA, "medium")
    assert args[:2] == ["-p", "say 1"]
    assert args[args.index("--system-prompt") + 1] == "be terse"
    assert args[args.index("--model") + 1] == "claude-opus-5-5"
    assert args[args.index("--effort") + 1] == "medium"
    assert args[args.index("--tools") + 1] == ""
    assert json.loads(args[args.index("--json-schema") + 1]) == SCHEMA
    assert args[args.index("--output-format") + 1] == "json"
    assert args[args.index("--setting-sources") + 1] == ""
    assert "--no-session-persistence" in args
    assert "--strict-mcp-config" in args


def test_parse_reads_the_structured_output():
    text = json.dumps({"type": "result", "is_error": False, "structured_output": {"x": 1}})
    assert parse_claude_output(text) == {"x": 1}


@pytest.mark.parametrize(
    "text",
    [
        json.dumps({"type": "result", "is_error": True, "result": "API Error: overloaded"}),
        json.dumps({"type": "result", "is_error": False, "result": "no thanks"}),
        "not json",
        "",
    ],
)
def test_parse_refuses_an_error_or_a_reply_without_json(text):
    with pytest.raises(GenerationRefused):
        parse_claude_output(text)


def test_complete_runs_claude_and_returns_the_json():
    seen = []

    def run(args: list[str]) -> str:
        seen.append(args)
        return json.dumps({"is_error": False, "structured_output": {"x": 2}})

    assert claude_code_complete("low", run=run)("s", "u", SCHEMA) == {"x": 2}
    assert seen[0][1] == "u"


def test_a_call_can_name_another_model():
    args = claude_code_args("s", "u", SCHEMA, "low", model="claude-sonnet-5-5")
    assert args[args.index("--model") + 1] == "claude-sonnet-5-5"


def test_the_judge_runs_on_sonnet():
    from seed.validate import JUDGE_MODEL

    assert JUDGE_MODEL == "claude-sonnet-5-5"
