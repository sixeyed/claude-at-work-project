"""`seed.reset.stores_from_environ`: the reset's stores, read from the environment (gh-52, plan
Task 3, decision 33).

The replay builds the same `Stores` the `seed reset` command does, so one function reads them.
A missing variable is a `ValueError` naming it, not a bare `KeyError`. Every test imports the
function inside itself, so a build without it fails each on `cannot import name
'stores_from_environ'`.
"""

from __future__ import annotations

import pytest

REQUIRED = {
    "AUTH_POSTGRES_DSN": "postgresql+asyncpg://a",
    "MESSAGING_POSTGRES_DSN": "postgresql+asyncpg://m",
    "CANVAS_POSTGRES_DSN": "postgresql+asyncpg://c",
    "ASSET_POSTGRES_DSN": "postgresql+asyncpg://s",
    "REDIS_CACHE_URL": "redis://r/0",
    "REDIS_STREAMS_URL": "redis://r/2",
    "ELASTICSEARCH_URL": "http://es:9200",
    "OBJECT_STORE_ENDPOINT": "http://garage:3900",
    "OBJECT_STORE_ACCESS_KEY": "key",
    "OBJECT_STORE_SECRET_KEY": "secret",
}


@pytest.fixture
def stores_from_environ():
    from seed.reset import stores_from_environ

    return stores_from_environ


def test_every_variable_is_read_into_its_field(stores_from_environ) -> None:
    stores = stores_from_environ({**REQUIRED, "OBJECT_STORE_BUCKET": "assets-x"})

    assert stores.auth == "postgresql+asyncpg://a"
    assert stores.messaging == "postgresql+asyncpg://m"
    assert stores.canvas == "postgresql+asyncpg://c"
    assert stores.asset == "postgresql+asyncpg://s"
    assert stores.cache_url == "redis://r/0"
    assert stores.streams_url == "redis://r/2"
    assert stores.elasticsearch_url == "http://es:9200"
    assert stores.bucket.endpoint == "http://garage:3900"
    assert stores.bucket.access_key == "key"
    assert stores.bucket.secret_key == "secret"
    assert stores.bucket.name == "assets-x"  # a bucket that is named stays named


@pytest.mark.parametrize("bucket", [{}, {"OBJECT_STORE_BUCKET": ""}], ids=["unset", "empty"])
def test_an_empty_or_unset_bucket_is_collabhub_assets(stores_from_environ, bucket) -> None:
    assert stores_from_environ({**REQUIRED, **bucket}).bucket.name == "collabhub-assets"


@pytest.mark.parametrize("name", sorted(REQUIRED))
def test_a_missing_variable_is_a_value_error_naming_it(stores_from_environ, name: str) -> None:
    environ = {k: v for k, v in REQUIRED.items() if k != name}

    with pytest.raises(ValueError, match=name):
        stores_from_environ(environ)
    # The positive: the rest of the environment alone is complete once it is put back.
    assert stores_from_environ({**environ, name: REQUIRED[name]}) is not None
