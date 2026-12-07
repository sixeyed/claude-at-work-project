"""R1's client: one second to connect, one second to answer, no retries (gh-52, Req 15; plan Task 2).

`shared.cache_client(url)` is what each of Auth, Messaging, Canvas and Asset builds its R1
client with. Nothing here opens a connection: the pool's settings are read off the object, and
a connection class is built from them without connecting.

The module is imported at the top: every test here needs it, so the red for the file is
`ModuleNotFoundError: No module named 'shared.cache'`.
"""

from __future__ import annotations

from shared.cache import R1_TIMEOUT_SECONDS, cache_client


def test_the_r1_client_times_out_after_a_second_and_never_retries() -> None:
    client = cache_client("redis://127.0.0.1:6379/0")
    kwargs = client.connection_pool.connection_kwargs
    connection = client.connection_pool.connection_class(**kwargs)

    # The plan's value, as a literal: the constant must say the same thing.
    assert R1_TIMEOUT_SECONDS == 1.0
    assert kwargs["socket_connect_timeout"] == 1.0
    assert kwargs["socket_timeout"] == 1.0
    assert kwargs["decode_responses"] is True
    # redis-py's default is a retry-less connection; a retry would turn one second into several.
    assert connection.retry.get_retries() == 0
