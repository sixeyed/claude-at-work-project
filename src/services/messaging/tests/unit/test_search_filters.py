"""Search filters: `from`, `in`, `after`, `before` (issue gh-18, register D52).

Three pure rules and the request they shape, all with no Elasticsearch:

* `parse_filters` turns the route's raw strings into a `SearchFilters`, or raises
  `FilterError` naming the field — counted, parsed and ordered in one place so
  the 400s read the same whichever filter was wrong;
* `effective_channels` is `in` ∩ the caller's visible channels — `in` can narrow
  what the caller sees and never add to it;
* `candidate_query` adds the filter clauses and, with no words, `match_all`.

Every name is reached as `search.<name>` on the module, never imported from it,
so a name that does not exist yet fails its own test rather than the collection.
That ES *honours* the clauses is integration (`test_search.py`).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from messaging import search
from shared import PageRequest

WORKSPACE = uuid.uuid4()
CHANNELS = [uuid.uuid4(), uuid.uuid4()]

A, B, C = (uuid.UUID(int=n) for n in (1, 2, 3))


def _ids(n: int) -> list[str]:
    return [str(uuid.uuid4()) for _ in range(n)]


def _refused(**raw) -> tuple[str, str]:
    """The field and message `parse_filters` refuses `raw` with."""
    with pytest.raises(search.FilterError) as caught:
        search.parse_filters(**raw)
    return caught.value.field, caught.value.message


def _request(query: str = "standup", filters=None, cursor=None) -> dict:
    page = PageRequest(limit=20, cursor=cursor)
    if filters is None:
        return search.candidate_query(WORKSPACE, CHANNELS, query, page)
    return search.candidate_query(WORKSPACE, CHANNELS, query, page, filters)


def _clauses(request: dict) -> list[dict]:
    return request["query"]["bool"]["filter"]


def _range(request: dict) -> list[dict]:
    return [c for c in _clauses(request) if "range" in c]


# --- parsing and counting ---------------------------------------------------


def test_no_filters_is_no_filters():
    """Breaks if an empty request is read as a filter, and every search is then a 400 or `match_all`."""
    parsed = search.parse_filters()

    assert parsed == search.NO_FILTERS
    assert parsed.given is False


@pytest.mark.parametrize(
    "raw",
    [
        pytest.param({"authors": [str(A)]}, id="one-author"),
        pytest.param({"channels": [str(B)]}, id="one-channel"),
        pytest.param({"after": "2026-11-01T00:00:00Z"}, id="after"),
        pytest.param({"before": "2026-11-01T00:00:00Z"}, id="before"),
    ],
)
def test_each_filter_alone_is_a_filter(raw):
    """Each input flipped alone: breaks if `given` listens to some of the four only."""
    assert search.parse_filters(**raw).given is True


def test_the_parsed_values_are_what_was_given():
    parsed = search.parse_filters(authors=[str(A)], channels=[str(B)], after="2026-11-01T00:00:00Z")

    assert parsed.authors == (A,)
    assert parsed.channels == (B,)
    assert parsed.after == datetime(2026, 11, 1, tzinfo=UTC)
    assert parsed.before is None


def test_ten_authors_pass_and_eleven_are_refused():
    """Both sides of the boundary: breaks if the cap is 9, 11, or absent."""
    assert len(search.parse_filters(authors=_ids(10)).authors) == 10

    assert _refused(authors=_ids(11)) == ("from", "At most 10 people.")


def test_ten_channels_pass_and_eleven_are_refused():
    assert len(search.parse_filters(channels=_ids(10)).channels) == 10

    assert _refused(channels=_ids(11)) == ("in", "At most 10 channels.")


def test_eleven_copies_of_one_id_are_refused():
    """Decision 12: the raw values are counted, then duplicates collapse.

    Breaks if the count is taken after de-duplication.
    """
    one = str(A)

    assert _refused(authors=[one] * 11) == ("from", "At most 10 people.")
    assert search.parse_filters(authors=[one] * 10).authors == (A,)


def test_a_repeated_id_is_kept_once_in_order():
    """First-seen order: breaks on a `set`, which would not promise it."""
    parsed = search.parse_filters(authors=[str(B), str(A), str(B)])

    assert parsed.authors == (B, A)


@pytest.mark.parametrize(
    ("param", "field", "message"),
    [
        ("authors", "from", "Not a user id."),
        ("channels", "in", "Not a channel id."),
    ],
)
@pytest.mark.parametrize("value", ["grace", ""])
def test_an_id_that_is_not_a_uuid_is_refused(param, field, message, value):
    """A good id beside the bad one: breaks if only the first value is read."""
    assert _refused(**{param: [str(A), value]}) == (field, message)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2026-11-01T00:00:00+01:00", datetime(2026, 10, 31, 23, 0, tzinfo=UTC)),
        ("2026-11-01T00:00:00Z", datetime(2026, 11, 1, 0, 0, tzinfo=UTC)),
        ("2026-11-01T00:00:00.5-05:00", datetime(2026, 11, 1, 5, 0, 0, 500000, tzinfo=UTC)),
    ],
)
def test_timestamps_with_an_offset_are_accepted(raw, expected):
    parsed = search.parse_filters(after=raw)

    assert parsed.after == expected
    assert parsed.after.tzinfo is not None


@pytest.mark.parametrize("field", ["after", "before"])
@pytest.mark.parametrize(
    "raw", ["2026-11-01T00:00:00", "2026-11-01", "yesterday", "1700000000", ""]
)
def test_a_timestamp_without_an_offset_is_refused(field, raw):
    """A naive time has no instant; a bare epoch number is not ISO 8601."""
    assert _refused(**{field: raw}) == (field, "Use an ISO 8601 timestamp with an offset.")


@pytest.mark.parametrize("field", ["after", "before"])
@pytest.mark.parametrize(
    "raw",
    [
        "0001-01-01T00:00:00+01:00",  # UTC conversion leaves year 0: OverflowError
        "9999-12-31T23:59:59-01:00",  # ...and year 10000
        "0100-01-01T00:00:00Z",  # %Y would not pad: "100-01-01T…" is no ES date
    ],
)
def test_a_timestamp_outside_years_1000_to_9999_is_a_400_on_its_field(field, raw):
    """Never a 500, never a malformed bound. The message is the code's; the field is pinned."""
    assert _refused(**{field: raw})[0] == field


@pytest.mark.parametrize("field", ["after", "before"])
@pytest.mark.parametrize("raw", ["1000-01-01T00:00:00Z", "9999-12-31T23:59:59Z"])
def test_the_first_and_last_accepted_years_still_pass(field, raw):
    """Positive half: the edge of the range is accepted, so the refusal is not blanket."""
    assert getattr(search.parse_filters(**{field: raw}), field) is not None


def test_after_must_be_earlier_than_before():
    """Equal is refused, one microsecond apart passes, reversed is refused."""
    t = datetime(2026, 11, 1, 12, 0, tzinfo=UTC)
    micro = timedelta(microseconds=1)

    assert _refused(after=t.isoformat(), before=t.isoformat()) == (
        "before",
        "Must be later than after.",
    )
    assert search.parse_filters(after=t.isoformat(), before=(t + micro).isoformat()).given
    assert _refused(after=(t + micro).isoformat(), before=t.isoformat())[0] == "before"


def test_after_and_before_compare_as_instants():
    """Breaks on a string compare, which gets both of these wrong."""
    # 01:00+01:00 is 00:00Z, earlier than 00:30Z — as strings it sorts later.
    earlier = "2026-11-01T01:00:00+01:00"
    later = "2026-11-01T00:30:00Z"

    assert search.parse_filters(after=earlier, before=later).given
    assert _refused(after=later, before=earlier) == ("before", "Must be later than after.")


def test_checks_run_in_the_documented_order_and_stop_at_the_first():
    """from count, from ids, in count, in ids, after, before, then after < before."""
    bad_after = "nope"
    assert _refused(authors=_ids(11), channels=["x"], after=bad_after)[0] == "from"
    assert _refused(authors=["x"], channels=_ids(11), after=bad_after)[0] == "from"
    assert _refused(channels=_ids(11), after=bad_after)[0] == "in"
    assert _refused(channels=["x"], after=bad_after)[0] == "in"
    assert _refused(after=bad_after, before=bad_after)[0] == "after"
    assert _refused(before=bad_after)[0] == "before"


# --- the query string --------------------------------------------------------


@pytest.mark.parametrize(
    "fields",
    [
        pytest.param({"authors": (A,)}, id="from"),
        pytest.param({"channels": (B,)}, id="in"),
        pytest.param({"after": datetime(2026, 11, 1, tzinfo=UTC)}, id="after"),
        pytest.param({"before": datetime(2026, 11, 1, tzinfo=UTC)}, id="before"),
    ],
)
def test_a_blank_query_with_any_one_filter_is_allowed(fields):
    """Breaks if the blank-query rule ignores one of the four filters."""
    assert search.validate_query("  ", search.SearchFilters(**fields)) == ""


def test_a_blank_query_with_no_filter_is_still_refused():
    """The positive half of the above: with nothing given, blank is still an error."""
    with pytest.raises(search.QueryRequiredError):
        search.validate_query("  ", search.NO_FILTERS)


def test_words_beside_a_filter_are_still_trimmed():
    assert search.validate_query("  standup ", search.parse_filters(authors=[str(A)])) == "standup"


# --- in ∩ visible -------------------------------------------------------------


def test_in_narrows_to_the_visible_channels_it_names():
    """`x` is named but not visible: breaks if `in` can add to the visible set."""
    filters = search.parse_filters(channels=[str(B), str(uuid.UUID(int=99))])

    assert search.effective_channels([A, B, C], filters) == [B]


def test_no_in_means_every_visible_channel():
    assert search.effective_channels([A, B, C], search.NO_FILTERS) == [A, B, C]


def test_other_filters_do_not_narrow_the_channels():
    """`from` alone leaves every visible channel: breaks if any filter empties the set."""
    filters = search.parse_filters(authors=[str(A)])

    assert search.effective_channels([A, B, C], filters) == [A, B, C]


def test_in_naming_only_unseeable_channels_leaves_none():
    """An empty set is what makes the service skip Elasticsearch (decision 2)."""
    filters = search.parse_filters(channels=[str(uuid.UUID(int=99))])

    assert search.effective_channels([A, B, C], filters) == []


# --- the Elasticsearch request ------------------------------------------------


def test_no_words_matches_everything_still_inside_the_tenancy_filters():
    """`match_all` is only safe because the workspace and channel terms stay."""
    request = _request("", search.parse_filters(authors=[str(A)]))

    assert request["query"]["bool"]["must"] == [{"match_all": {}}]
    assert {"term": {"workspaceId": str(WORKSPACE)}} in _clauses(request)
    assert {"terms": {"channelId": [str(c) for c in CHANNELS]}} in _clauses(request)
    assert {"term": {"deleted": False}} in _clauses(request)


def test_words_and_a_filter_together():
    """Breaks if a filter replaces the words, or the words are dropped beside one."""
    request = _request("standup notes", search.parse_filters(authors=[str(A)]))

    assert request["query"]["bool"]["must"] == [
        {"match": {"body": {"query": "standup notes", "operator": "and"}}}
    ]
    assert {"terms": {"authorId": [str(A)]}} in _clauses(request)


def test_from_filters_on_author_ids_and_only_when_given():
    several = _request(filters=search.parse_filters(authors=[str(B), str(A)]))
    none = _request(filters=search.parse_filters(channels=[str(B)]))
    unfiltered = _request()

    assert {"terms": {"authorId": [str(B), str(A)]}} in _clauses(several)
    for request in (none, unfiltered):
        assert not [c for c in _clauses(request) if "authorId" in str(c)]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        pytest.param(
            {"after": "2026-11-01T09:00:00Z"},
            {"gte": "2026-11-01T09:00:00.000Z"},
            id="after-only",
        ),
        pytest.param(
            {"before": "2026-11-01T09:00:00Z"},
            {"lt": "2026-11-01T09:00:00.000Z"},
            id="before-only",
        ),
        pytest.param(
            {"after": "2026-11-01T09:00:00Z", "before": "2026-11-02T09:00:00Z"},
            {"gte": "2026-11-01T09:00:00.000Z", "lt": "2026-11-02T09:00:00.000Z"},
            id="both",
        ),
        pytest.param({}, None, id="neither"),
    ],
)
def test_after_is_gte_and_before_is_lt(raw, expected):
    """Inclusive after, exclusive before, only the keys given."""
    request = _request(filters=search.parse_filters(**raw))

    if expected is None:
        assert _range(request) == []
    else:
        assert _range(request) == [{"range": {"createdAt": expected}}]


def test_bounds_are_sent_in_utc_to_the_millisecond():
    """Decision 13: converted to UTC and truncated (not rounded) before ES sees them."""
    request = _request(
        filters=search.parse_filters(
            after="2026-11-01T00:00:00.123987+01:00", before="2026-11-01T00:00:00.9999+01:00"
        )
    )

    assert _range(request) == [
        {
            "range": {
                "createdAt": {"gte": "2026-10-31T23:00:00.123Z", "lt": "2026-10-31T23:00:00.999Z"}
            }
        }
    ]


def test_filters_leave_the_rest_of_the_request_alone():
    """Sort, size and the cursor are as without filters, so `search_after` still pages."""
    last = str(uuid.uuid4())
    filters = search.parse_filters(authors=[str(A)], after="2026-11-01T00:00:00Z")

    request = _request("", filters, cursor=(last,))

    assert request["sort"] == [{"messageId": "desc"}]
    assert request["size"] == 21
    assert request["search_after"] == [last]
