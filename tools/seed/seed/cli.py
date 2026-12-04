"""`uv run seed <stage>` — one subcommand per stage, each reading and writing files."""

from __future__ import annotations

import argparse
from collections.abc import Callable

COMMANDS: dict[
    str, tuple[str, Callable[[argparse.ArgumentParser], None], Callable[[argparse.Namespace], int]]
] = {}


def command(name: str, help_text: str):
    """Register a stage: `configure(parser)` adds its arguments, the decorated function runs it."""

    def register(configure: Callable[[argparse.ArgumentParser], None]):
        def wrap(run: Callable[[argparse.Namespace], int]):
            COMMANDS[name] = (help_text, configure, run)
            return run

        return wrap

    return register


def main(argv: list[str] | None = None) -> int:
    # Importing the stages registers their commands.
    from seed import stages  # noqa: F401

    parser = argparse.ArgumentParser(prog="seed", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    for name, (help_text, configure, _) in COMMANDS.items():
        configure(sub.add_parser(name, help=help_text))
    args = parser.parse_args(argv)
    return COMMANDS[args.command][2](args)
