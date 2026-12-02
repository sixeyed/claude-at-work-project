"""An issue's attachments, downloaded by the runner for the agents, who can fetch nothing:
which links are attachments, what is kept, where it lands, and the section the issue copy
gains — pure functions over the issue's text, with the download passed in."""

from __future__ import annotations

from pathlib import Path

import pytest
from delivery.run.attachments import (
    ATTACHMENTS_DIR,
    MAX_BYTES,
    AttachmentError,
    attachment_urls,
    http_fetch,
    localise,
)

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 32
ASSET = "https://github.com/user-attachments/assets/0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0"
FILE = "https://github.com/user-attachments/files/18234567/pop-tokens.json"
BODY = f"""## Summary

Restyle the shell in Pop.

![chat screen]({ASSET})

The tokens are in [pop-tokens.json]({FILE}).
"""


class Fetcher:
    """Answers each URL from `answers` — (bytes, content type) or an exception — and counts calls."""

    def __init__(self, answers: dict[str, tuple[bytes, str] | Exception]) -> None:
        self.answers = answers
        self.calls: list[str] = []

    def __call__(self, url: str, max_bytes: int) -> tuple[bytes, str]:
        self.calls.append(url)
        answer = self.answers[url]
        if isinstance(answer, Exception):
            raise answer
        return answer


def ok() -> Fetcher:
    return Fetcher({ASSET: (PNG, "image/png"), FILE: (b'{"ink": "#121212"}', "application/json")})


def section(text: str) -> str:
    return text.split("## Attachments — downloaded by the runner\n", 1)[1]


def test_attachment_links_are_githubs_user_attachments_only_in_order_once_each():
    text = (
        f"{BODY}\nAgain: {ASSET}\n"
        "Not these: https://github.com/sixeyed/repo/blob/main/x.png, "
        "http://github.com/user-attachments/assets/abc, "
        "https://example.com/user-attachments/assets/abc\n"
    )

    assert attachment_urls(text) == [ASSET, FILE]


def test_an_issue_with_no_attachments_is_left_as_it_is_and_fetches_nothing(tmp_path):
    fetch = Fetcher({})

    assert localise("## Summary\n\nNothing attached.\n", tmp_path, fetch) == (
        "## Summary\n\nNothing attached.\n"
    )
    assert fetch.calls == []


def test_each_attachment_is_saved_under_the_attachments_dir_and_listed_with_its_path(tmp_path):
    text = localise(BODY, tmp_path, ok())

    assert text.startswith(BODY)
    assert (
        tmp_path / ATTACHMENTS_DIR / "0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.png"
    ).read_bytes() == PNG
    assert (tmp_path / ATTACHMENTS_DIR / "18234567-pop-tokens.json").read_text() == (
        '{"ink": "#121212"}'
    )
    listed = section(text)
    assert f"| {ASSET} | `{ATTACHMENTS_DIR}/0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.png` |" in listed
    assert f"| {FILE} | `{ATTACHMENTS_DIR}/18234567-pop-tokens.json` |" in listed


def test_the_issues_own_links_are_not_rewritten(tmp_path):
    text = localise(BODY, tmp_path, ok())

    assert f"![chat screen]({ASSET})" in text
    assert f"[pop-tokens.json]({FILE})" in text


def test_an_attachment_linked_twice_is_fetched_once(tmp_path):
    fetch = ok()

    localise(f"{BODY}\n![again]({ASSET})\n", tmp_path, fetch)

    assert fetch.calls == [ASSET, FILE]


@pytest.mark.parametrize(
    ("content_type", "name"),
    [
        ("image/jpeg", "a.jpg"),
        ("image/gif", "a.gif"),
        ("image/webp", "a.webp"),
        ("image/png; charset=binary", "a.png"),
    ],
)
def test_an_asset_is_named_by_its_content_type(tmp_path, content_type, name):
    asset = "https://github.com/user-attachments/assets/a"

    localise(f"![x]({asset})", tmp_path, Fetcher({asset: (b"img", content_type)}))

    assert (tmp_path / ATTACHMENTS_DIR / name).read_bytes() == b"img"


@pytest.mark.parametrize(
    ("url", "answer", "reason"),
    [
        (
            "https://github.com/user-attachments/files/1/page.html",
            (b"<html>", "text/html"),
            "not downloaded: .html is not a type the runner keeps",
        ),
        (
            "https://github.com/user-attachments/files/2/kit.zip",
            (b"PK", "application/zip"),
            "not downloaded: .zip is not a type the runner keeps",
        ),
        (
            "https://github.com/user-attachments/assets/b",
            (b"%PDF", "application/pdf"),
            "not downloaded: application/pdf is not a type the runner keeps",
        ),
    ],
)
def test_a_type_the_runner_does_not_keep_is_listed_as_not_downloaded(tmp_path, url, answer, reason):
    text = localise(f"See {url}\n", tmp_path, Fetcher({url: answer}))

    assert f"| {url} | {reason} |" in section(text)
    assert not (tmp_path / ATTACHMENTS_DIR).exists() or not any(
        (tmp_path / ATTACHMENTS_DIR).iterdir()
    )


def test_a_file_whose_name_is_not_kept_is_never_fetched(tmp_path):
    url = "https://github.com/user-attachments/files/1/page.html"
    fetch = Fetcher({})

    localise(f"See {url}\n", tmp_path, fetch)

    assert fetch.calls == []


def test_a_failed_download_is_listed_with_why_and_the_rest_still_arrive(tmp_path):
    fetch = Fetcher({ASSET: AttachmentError("HTTP 404"), FILE: (b"{}", "application/json")})

    text = localise(BODY, tmp_path, fetch)

    assert f"| {ASSET} | not downloaded: HTTP 404 |" in section(text)
    assert (tmp_path / ATTACHMENTS_DIR / "18234567-pop-tokens.json").exists()


def test_an_attachment_over_the_cap_is_not_kept(tmp_path):
    big = b"x" * (MAX_BYTES + 1)
    fetch = Fetcher({ASSET: (big, "image/png"), FILE: (b"{}", "application/json")})

    text = localise(BODY, tmp_path, fetch)

    assert f"| {ASSET} | not downloaded: larger than {MAX_BYTES // 2**20} MB |" in section(text)
    assert not (tmp_path / ATTACHMENTS_DIR / "0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.png").exists()


def test_the_cap_is_ten_megabytes():
    assert MAX_BYTES == 10 * 2**20


def test_a_file_name_cannot_climb_out_of_the_attachments_dir(tmp_path):
    url = "https://github.com/user-attachments/files/7/..%2F..%2Fescape.md"

    text = localise(f"See {url}\n", tmp_path, Fetcher({url: (b"# hi", "text/markdown")}))

    saved = list((tmp_path / ATTACHMENTS_DIR).iterdir())
    assert [p.name for p in saved] == ["7-..-2F..-2Fescape.md"]
    assert not (tmp_path / "escape.md").exists()
    assert f"`{ATTACHMENTS_DIR}/7-..-2F..-2Fescape.md`" in section(text)


def test_each_run_starts_with_an_empty_attachments_dir(tmp_path):
    stale = tmp_path / ATTACHMENTS_DIR / "old.png"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"old")

    localise(BODY, tmp_path, ok())

    assert not stale.exists()


def test_the_section_tells_the_agent_what_the_paths_are_relative_to(tmp_path):
    text = localise(BODY, tmp_path, ok())

    assert "paths are from the worktree's root" in section(text)


def test_the_attachments_live_under_build_so_they_are_never_committed():
    assert Path(ATTACHMENTS_DIR).parts[0] == "build"


def test_only_https_is_ever_fetched():
    with pytest.raises(AttachmentError, match="only https"):
        http_fetch("http://github.com/user-attachments/assets/a", MAX_BYTES)
