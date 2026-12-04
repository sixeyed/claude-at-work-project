"""Collecting the story's sources: the register, ADRs, transcripts, issues."""

from __future__ import annotations

from datetime import date
from pathlib import Path

from seed.sources import collect, parse_adr_date, parse_register, parse_transcript

FIXTURES = Path(__file__).parent / "fixtures"
REGISTER = (FIXTURES / "repo/docs/design/07-open-decisions-register.md").read_text()


def test_parse_register_row():
    d30 = next(s for s in parse_register(REGISTER) if s.ref == "D30")
    assert d30.kind == "decision"
    assert d30.date == date(2026, 9, 14)
    assert "WebSocket" in d30.text


def test_parse_register_open_row_has_no_date():
    d11 = next(s for s in parse_register(REGISTER) if s.ref == "D11")
    assert d11.date is None


def test_parse_adr_date():
    assert parse_adr_date("261123-a-label-starts-a-delivery.md") == date(2026, 11, 23)


def test_transcript_date_from_header():
    source = parse_transcript(FIXTURES / "public/chapters/ch09/conversations/01-preview.md")
    assert source.date == date(2026, 10, 15)
    assert source.title.startswith("Preview environments")


def test_collect_reads_issues_with_their_dates():
    issues = [
        {"number": 18, "title": "Search filters", "body": "b", "createdAt": "2026-11-30T21:30:00Z"}
    ]
    found = collect(FIXTURES / "repo", FIXTURES / "public", issues, commits=[])
    issue = next(s for s in found if s.ref.startswith("gh-"))
    assert (issue.ref, issue.date) == ("gh-18", date(2026, 11, 30))


def test_collect_skips_docs_project():
    found = collect(FIXTURES / "repo", None, [], commits=[])
    assert not any("book production" in s.text for s in found)
    assert {s.kind for s in found} == {"decision", "adr", "issue"}


def test_collect_reads_local_issues_but_not_the_exemplar():
    found = collect(FIXTURES / "repo", None, [], commits=[])
    local = [s for s in found if s.kind == "issue"]
    assert [(s.ref, s.title) for s in local] == [("issue-3", "Issue 3 — Message threads")]
