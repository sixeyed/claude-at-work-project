# Send-back to the test-writer — gh-16 (from the code-reviewer, round 1)

The build is complete and green. One major bug shows up only under a race that no approved test
drives. A probe against the real code fails. This repo fixes a bug test-first (CLAUDE.md, D32), so
the red test comes from the test pair. The code-writer then fixes the code against it. The plan
does not change. Every other finding is in `reviews/code-reviewer-1.md`, and all of them are minor.

## 1. `load_state` loses whatever a concurrent fold commits between its two reads — major

**Where:** `src/services/canvas/canvas/updates.py:53-59`. `load_state` reads the snapshot first,
then the log. These are two statements under READ COMMITTED, with no lock. A fold can commit
between them, for example a join or the 200-row trigger on another pod. When that happens, the
snapshot read sees the state from before the fold, and the log read finds the folded rows already
deleted. `sync_step1` then answers with a `sync_step2` that leaves out every update the fold took.
If the design was never folded before, that is the whole document. The client shows a partial or
empty canvas. Later relayed updates that build on the missing structs get parked by Yjs as pending,
so the client stays diverged until it reloads. This breaks Req 8 and the *Paths* row "Late joiner
while others draw: nothing missed". Nothing is lost in storage.

**What ran:** the probe below, in a sketch copy of `src/services/canvas`
(`.claude/delivery/sketch.sh pytest canvas/tests/integration/test_probe_load_state.py`):
`AssertionError: assert {} == {'a': 1, 'b': 1, 'c': 1}`. In the copy, I swapped the two reads in
`load_state` (log first, then snapshot), and the probe passed. All 29 tests in `test_sync.py` and
`test_snapshots.py` still passed with the swap.

**Why my stage can't fix it:** a reviewer writes no code or tests. The code-writer may not write
the test that pins it.

**The test to add** (integration, `canvas/tests/integration/test_snapshots.py`, beside
`test_an_update_appended_during_a_fold_is_kept_for_the_next`, reusing that file's `_update` and
`_held`):

```python
async def test_a_state_read_across_a_concurrent_fold_keeps_every_update(
    canvas_url, ada, make_design, engine
):
    """A fold that commits between the state read's statements must not drop what it folded."""
    from canvas.crdt import fold
    from canvas.updates import append_update, load_state, lock_and_read, write_fold

    design = uuid.UUID(await make_design(canvas_url, ada))
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    for key in ("a", "b", "c"):
        async with sessions() as session:
            await append_update(session, design, _update(key))

    async with sessions() as folding:
        # Hold the log, so a reader that has already read one table waits on the other.
        await folding.execute(text("LOCK TABLE document_updates IN ACCESS EXCLUSIVE MODE"))

        async def read():
            async with sessions() as reading:
                return await load_state(reading, design)

        reader = asyncio.create_task(read())
        await asyncio.sleep(1.0)
        assert not reader.done()  # the read is mid-way, held on the log

        state, log = await lock_and_read(folding, design)
        await write_fold(folding, design, fold(state, [r.update for r in log]), [r.seq for r in log])
        await folding.commit()

    loaded_state, loaded_log = await asyncio.wait_for(reader, 5)
    assert _held(fold(loaded_state, loaded_log).state) == {"a": 1, "b": 1, "c": 1}
```

**Expected red:** `AssertionError: assert {} == {'a': 1, 'b': 1, 'c': 1}`, which I observed.
**Wrong build it fails:** snapshot-then-log reads in separate statements. **Fixes it passes:** log
first, then snapshot. Any row a fold deleted before the log read is already in the snapshot read
after it, and a row read in both is applied twice, which Yjs ignores. One REPEATABLE READ
transaction also passes. If the code-writer chooses that instead, it must make sure the snapshot
is taken before the lock wait. Swapping the order is the smaller change, and it is the one I ran.

**The fix, for the code-writer:** in `load_state`, read `_log` before `_snapshot`. Add a docstring
line explaining why the order matters, and mention it in doc 03 §5. `lock_and_read` is unaffected:
it reads after taking the lock, and folds serialize on that lock.
