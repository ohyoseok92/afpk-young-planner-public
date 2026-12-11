"""Regenerate one-command entrypoints after changing policy_sources.py."""

from pathlib import Path
from policy_sources import SOURCES

HERE = Path(__file__).parent
for policy_id in SOURCES:
    (HERE / f"{policy_id}.py").write_text(
        f'"""Collect the {SOURCES[policy_id].title} source snapshot."""\n'
        'from _core import cli\n\n'
        f'if __name__ == "__main__":\n    cli("{policy_id}")\n',
        encoding="utf-8",
    )
