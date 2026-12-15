"""The steps of docs/view-a-building.md run as written."""

import re
import shutil
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / "docs" / "view-a-building.md"
FIXTURE = ROOT / "tests" / "fixtures" / "core-stacked-zoning-scene.json"
BLOCK = re.compile(r"(<!-- not run[^>]*-->\n)?```python\n(.*?)```", re.DOTALL)
LINK = re.compile(r"\]\(([^)#:\s]+)(?:#[^)]*)?\)")


def _runnable():
    blocks = BLOCK.findall(PAGE.read_text(encoding="utf-8"))
    assert len(blocks) == 4
    return [code for marker, code in blocks if not marker]


def test_building_and_result_steps_run():
    pytest.importorskip("anywidget")
    pytest.importorskip("epsm_core")
    show, colour, _ = _runnable()
    namespace = {}
    exec(show, namespace)  # noqa: S102 - the page's own examples
    exec(colour, namespace)  # noqa: S102
    widget = namespace["widget"]
    assert len(widget.scene["objects"]) == 12
    assert widget.results


def test_saved_mixed_use_scene_step_runs(tmp_path, monkeypatch, capsys):
    pytest.importorskip("anywidget")
    shutil.copy(FIXTURE, tmp_path / "stacked-zoning-scene.json")
    monkeypatch.chdir(tmp_path)
    exec(_runnable()[2], {})  # noqa: S102 - the page's own example
    lines = capsys.readouterr().out.split("\n")
    assert lines[0].endswith("non_residential")
    assert lines[1].endswith(" residential") and lines[2].endswith(" residential")


def test_relative_links_resolve():
    for target in LINK.findall(PAGE.read_text(encoding="utf-8")):
        assert (PAGE.parent / target).exists(), target
