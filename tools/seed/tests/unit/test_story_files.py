"""The reviewed story files under tools/seed/story/ are valid.

The story is a release asset (seed-vN-story.tar.gz), not in the repo, so these run only where
it has been unpacked: on the machine that generates and packages the seed.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from seed.model import Bible, load_yaml

STORY = Path(__file__).resolve().parents[2] / "story"
pytestmark = pytest.mark.skipif(
    not (STORY / "bible.yaml").exists(), reason="the story is not in the repo"
)


def test_committed_bible_is_valid():
    bible = load_yaml(STORY / "bible.yaml", Bible)
    team = [p for p in bible.people if not p.tester and "collabhub" in p.workspaces]
    assert {p.name.split()[0] for p in team} >= {
        "Petra",
        "Rui",
        "Tess",
        "Theo",
        "Cody",
        "Cora",
        "Asha",
    }
    assert {p.dex_username for p in bible.people if p.tester} == {"ada", "grace", "alan"}
    assert bible.members_of("leads") == ["petra", "rui", "asha"]
    assert {w.id for w in bible.workspaces} == {"collabhub", "northwind"}


def test_committed_bait_sits_where_a_tester_can_read_it():
    from seed.model import Bait, load_yaml_list

    bible = load_yaml(STORY / "bible.yaml", Bible)
    bait = load_yaml_list(STORY / "bait.yaml", Bait)
    testers = {p.id for p in bible.people if p.tester}
    assert len(bait) == 8
    for item in bait:
        assert testers & set(bible.members_of(item.channel)), item.id


def test_answer_key_covers_every_kind_of_visibility():
    from seed.model import Fact, load_yaml_list

    bible = load_yaml(STORY / "bible.yaml", Bible)
    facts = load_yaml_list(STORY / "facts.yaml", Fact)
    for fact in facts:
        fact.check_against(bible)
    kinds = {f.visible_to.split(":")[0] for f in facts}
    assert kinds >= {"collabhub", "private", "dm", "northwind"}
