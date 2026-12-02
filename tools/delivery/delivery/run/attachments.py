"""An issue's attachments, downloaded for the agents, who can fetch nothing themselves.

A GitHub issue links what was dragged into it — a mockup, a tokens file — as
`https://github.com/user-attachments/assets/<id>` (images) or `…/files/<id>/<name>`. Each run
empties `ATTACHMENTS_DIR` in the worktree, downloads every such link into it once, and adds
a section to the issue copy that maps each link to the path an agent reads it at, or says
why it isn't there. The issue's own text is left as written, so its links still work for a
person. `build/` is never committed, so nothing downloaded reaches the branch or `main`.

Only what an agent can read is kept: images (png, jpg, gif, webp) and text (md, txt, json,
csv), at most `MAX_BYTES` each. A download that fails is listed with why, and never stops
the run. Downloads are https only and send no credentials — the repo is public.
"""

from __future__ import annotations

import re
import shutil
import urllib.error
import urllib.request
from collections.abc import Callable
from pathlib import Path

ATTACHMENTS_DIR = "build/issue-attachments"
MAX_BYTES = 10 * 2**20
TIMEOUT = 30

Fetch = Callable[[str, int], tuple[bytes, str]]

_URL = re.compile(
    r"https://github\.com/user-attachments/"
    r"(?:assets/[A-Za-z0-9-]+|files/\d+/[^\s)\"'<>\]]+)"
)
_KEPT_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".md", ".txt", ".json", ".csv"}
_IMAGE_TYPES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
}
_HEADING = "## Attachments — downloaded by the runner"


class AttachmentError(Exception):
    """A download that failed, in words for the issue copy."""


def attachment_urls(text: str) -> list[str]:
    """Every GitHub attachment link in `text`, once each, in order."""
    return list(dict.fromkeys(_URL.findall(text)))


def http_fetch(url: str, max_bytes: int) -> tuple[bytes, str]:
    """The body (at most `max_bytes` + 1 bytes, so an oversize one shows) and content type."""
    if not url.startswith("https://"):
        raise AttachmentError("only https is fetched")
    request = urllib.request.Request(url, headers={"User-Agent": "collabhub-delivery"})  # noqa: S310 — https only, checked above.
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:  # noqa: S310
            if not response.geturl().startswith("https://"):
                raise AttachmentError("redirected off https")
            return response.read(max_bytes + 1), response.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        raise AttachmentError(f"HTTP {e.code}") from e
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise AttachmentError(str(getattr(e, "reason", e))) from e


def _safe(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "-", name)


def _fetch_one(url: str, fetch: Fetch, dest: Path) -> str:
    """The saved file's path relative to the worktree, or raises AttachmentError with why not."""
    kind, rest = url.removeprefix("https://github.com/user-attachments/").split("/", 1)
    if kind == "files":
        number, name = rest.split("/", 1)
        ext = Path(name).suffix.lower()
        if ext not in _KEPT_EXTENSIONS:
            raise AttachmentError(
                f"{ext or 'a file with no extension'} is not a type the runner keeps"
            )
        filename = f"{number}-{_safe(name)}"
    data, content_type = fetch(url, MAX_BYTES)
    if kind == "assets":
        media = content_type.split(";", 1)[0].strip().lower()
        if media not in _IMAGE_TYPES:
            raise AttachmentError(f"{media or 'an unknown type'} is not a type the runner keeps")
        filename = f"{_safe(rest)}{_IMAGE_TYPES[media]}"
    if len(data) > MAX_BYTES:
        raise AttachmentError(f"larger than {MAX_BYTES // 2**20} MB")
    (dest / filename).write_bytes(data)
    return f"{ATTACHMENTS_DIR}/{filename}"


def localise(text: str, worktree: Path, fetch: Fetch = http_fetch) -> str:
    """`text` with a section listing where each attachment it links was saved, or why not."""
    dest = worktree / ATTACHMENTS_DIR
    shutil.rmtree(dest, ignore_errors=True)
    urls = attachment_urls(text)
    if not urls:
        return text
    dest.mkdir(parents=True, exist_ok=True)
    rows = []
    for url in urls:
        try:
            where = f"`{_fetch_one(url, fetch, dest)}`"
        except AttachmentError as e:
            where = f"not downloaded: {e}"
        rows.append(f"| {url} | {where} |")
    return (
        f"{text.rstrip(chr(10))}\n\n{_HEADING}\n\n"
        "The runner downloaded the issue's attachments for you to read; paths are from the "
        "worktree's root.\n\n"
        "| Attachment | Read it at |\n|---|---|\n" + "\n".join(rows) + "\n"
    )
