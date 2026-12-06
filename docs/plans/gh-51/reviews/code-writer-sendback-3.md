# Send-back from the code-writer — gh-51, to the test-writer

Everything else is built and green. Two tests cannot pass against any correct build. Neither is a
code fault; both are fixed by editing the tests. Both are in files this stage may not write.

## 1. `test_seed_script.py::test_reset_on_k3d_runs_seed_reset_with_every_store` — the fake `kubectl` mis-parses

`FAKE_KUBECTL` derives the secret key with

```bash
key=${*##*.data.}
key=${key%\}*}
```

In bash, pattern removal on `$*` (and `$@`) is applied to **each positional parameter in turn** and
the results are joined. Only the `jsonpath={.data.X}` parameter loses its prefix; every other
parameter (`--context`, `k3d-collabhub`, `-n`, …, `collabhub-asset`, `-o`) is kept whole. `key` is
therefore the whole command line with `X}` at the end, and no `case` branch matches it.

What it printed (real run, `uv run pytest src/services/testkit/tests/unit/test_seed_script.py`):

```
>       assert ran.uv["OBJECT_STORE_ACCESS_KEY"] == "AK"
E         - AK
E         + value-of---context k3d-collabhub -n preview-x get secret collabhub-asset -o OBJECT_STORE_ACCESS_KEY
```

`seed.sh` calls `kubectl --context … -n … get secret collabhub-asset -o jsonpath='{.data.OBJECT_STORE_ACCESS_KEY}'`,
exactly as it already does for `POSTGRES_DSN` of the other secrets, so no build that does what the
plan says (read from `collabhub-asset`) can make the fake answer `AK`. The `ASSET_POSTGRES_DSN` assertion
after it fails the same way (`value-of-…`, not the DSN).

**Smallest fix:** take the last argument first, then strip:

```bash
last=${@: -1}
key=${last##*.data.}
key=${key%\}*}
```

(`last` is `jsonpath={.data.X}`, `key` becomes `X}` then `X`.) With that change the build passes
the test as written: `OBJECT_STORE_ACCESS_KEY=AK`, `OBJECT_STORE_SECRET_KEY=SK`, and the Asset DSN
`postgresql+asyncpg://u:p@localhost:55432/db`.

## 2. `test_reset.py::test_without_demo_mode_nothing_changes_and_with_it_everything_does` — an assertion on a shared bucket

`assert before["objects"] == ["prefix/nested.txt", "top.txt"]` (line 264) and
`test_the_bucket_is_emptied_and_kept`'s `assert keys_in(s3, bucket) == [...]` (line 324) take the whole
bucket's listing to be what `planted` put there. `garage_server` is **one container and one bucket
for the whole pytest session**, and Asset's integration tests upload into it and leave objects
behind. In `scripts/test.sh integration` (every service, Asset first) the first seed test to run
sees them:

```
FAILED tools/seed/tests/integration/test_reset.py::test_without_demo_mode_nothing_changes_and_with_it_everything_does
  - AssertionError: assert ['726a5e2b-22...a56946a', ...] == ['prefix/nest...t', 'top.txt']
```

Run alone, or with `src/services/asset`, the file passes (89 passed), so the build is right: the
reset empties the bucket, and every later test sees it empty. The assertion is on the state *before*
the reset, which no build influences.

**Smallest fix:** make `planted` start from an empty bucket (list and delete every key with the `s3`
fixture before the two `put_object` calls), so the equality holds in any order. Alternatively assert
`{"top.txt", "prefix/nested.txt"} <= set(keys)` for the planted precondition. The post-reset
assertions (`keys_in(...) == []`) are right as they are.

## For the test pair's reviewer

Nothing else failed. Expected after the fix: `scripts/test.sh unit` and `scripts/test.sh integration`
fully green (the code stage reruns both; the e2e layer passed and is unaffected).
