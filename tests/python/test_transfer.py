"""Binary notebook transfer keeps every coordinate exactly and matches the frontend."""

import json
from array import array
from pathlib import Path

from epsm_viewer.scene import validate_scene
from epsm_viewer.transfer import FORMAT, encode_scene

FIXTURES = Path(__file__).parents[1] / "fixtures"


def decode(packed):
    """Reference decoder for the documented layout (the frontend's is src/transfer.ts)."""
    coordinates, rings = array("d"), array("I")
    coordinates.frombytes(packed["coordinates"])
    rings.frombytes(packed["rings"])
    points = iter(zip(*[iter(coordinates)] * 3))
    words = iter(rings)
    objects = []
    for obj in packed["meta"]["objects"]:
        polygons = [[list(next(points)) for _ in range(next(words))] for _ in range(next(words))]
        objects.append({**obj, "vertices": polygons[0], "holes": polygons[1:]})
    return {**packed["meta"], "objects": objects}


def test_core_scene_round_trips_and_matches_frontend_fixture():
    scene = validate_scene(json.loads((FIXTURES / "core-facade-scene.json").read_text()))
    packed = encode_scene(scene)
    assert packed["format"] == FORMAT
    assert decode(packed) == scene
    assert all("vertices" not in obj for obj in packed["meta"]["objects"])
    # The same bytes are decoded by the frontend test in tests/geometry.test.mjs.
    assert packed["coordinates"] == (FIXTURES / "core-facade-scene.coordinates.bin").read_bytes()
    assert packed["rings"] == (FIXTURES / "core-facade-scene.rings.bin").read_bytes()


def test_widget_syncs_packed_scene_and_keeps_scene_in_kernel():
    from epsm_viewer import scene_widget

    scene = validate_scene(json.loads((FIXTURES / "core-facade-scene.json").read_text()))
    widget = scene_widget(scene)
    state = widget.get_state()
    assert "scene" not in state
    assert state["_scene_format"] == FORMAT
    assert isinstance(state["_scene_coordinates"], (bytes, memoryview))
    assert (
        decode(
            {
                "meta": state["_scene_meta"],
                "coordinates": bytes(state["_scene_coordinates"]),
                "rings": bytes(state["_scene_rings"]),
            }
        )
        == scene
    )
    # ipywidgets sends these two values as binary message buffers, not JSON.
    from ipywidgets.widgets.widget import _remove_buffers

    _, paths, buffers = _remove_buffers(state)
    assert sorted(paths) == [["_scene_coordinates"], ["_scene_rings"]]
    assert sum(len(buffer) for buffer in buffers) == len(state["_scene_coordinates"]) + len(
        state["_scene_rings"]
    )
    widget.scene = {**scene, "objects": scene["objects"][:3]}
    assert len(widget._scene_meta["objects"]) == 3
    widget.close()
