# Send-back from the code-writer to the test-writer — gh-52, round 1

Everything else is built and green: the integration (900 passed) and e2e layers, lint, helm lint and the
convention and security checks. Two tests cannot pass against any correct build. Both are the only unit failures
(`2 failed, 2103 passed, 11 skipped`).

## 1. `tools/seed/tests/unit/test_replay_text.py::test_a_link_to_a_mapped_message_is_its_url_with_the_mapped_id`

The input body is `f"a {{{{message:{in_opening.id}}}}} and b {{{{message:{replayed.id}}}}}"`. The expected output
is `f"a {ORIGIN}/c/…?message={in_opening.id}" f" b {ORIGIN}/c/…?message={new_id}"` — the word `and` has gone.

It printed:

```
-  … b https://demo.example/c/…?message=c2f9fe94-…
+  … and b https://demo.example/c/…?message=c2f9fe94-…
```

`body_for` rewrites the two links and nothing else, as the plan says (decision 5: links, origin, mentions); a build
that deleted "and" would be wrong. Smallest fix: the second expected fragment is `f" and b {ORIGIN}/c/…"`.
It then passes against the built code (the links themselves are correct in the diff above).

## 2. `src/services/testkit/tests/unit/test_demo_scripts.py::test_a_demo_preview_installs_both_charts_in_demo_mode_and_seeds_nothing`

`_demo_builds` is `c.startswith("docker build") and "collabhub/demo:" in c`. `"docker buildx imagetools inspect …/demo:t"`
also starts with `docker build`, and the plan makes `deploy.sh app` run exactly that inspect for the demo image in demo
mode (decision 24; `test_deploy_app_checks_the_demo_image_only_in_demo_mode` demands 7 inspects). A demo preview runs
`build.sh --push` and then `app`, so it always records one build **and** one inspect: `assert len(_demo_builds(calls)) == 1`
printed `2 == 1`, the two being `docker build --file …/docker/demo/Dockerfile …` and
`docker buildx imagetools inspect localhost:5500/collabhub/demo:t`. The two tests contradict each other.

Smallest fix: `c.startswith("docker build ")` (trailing space, so `buildx` does not match). Then the assertion sees the
one real build and passes against the built scripts.
