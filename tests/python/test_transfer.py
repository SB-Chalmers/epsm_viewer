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


def test_widget_methods_match_the_browser_scene_api():
    import pytest
    from epsm_viewer import scene_widget

    scene = validate_scene(json.loads((FIXTURES / "core-facade-scene.json").read_text()))
    first, second = scene["objects"][0]["id"], scene["objects"][1]["id"]
    widget = scene_widget(scene)
    sent = []
    widget.send = sent.append
    widget.select(first)
    assert widget.selected_surface == first
    widget.select(None)
    assert widget.selected_surface == ""
    with pytest.raises(KeyError):
        widget.select("missing")
    widget.colour_by({first: "#d7301f", second: "#FFF"})
    assert widget.colours == {first: "#d7301f", second: "#FFF"}
    with pytest.raises(ValueError):
        widget.colour_by({first: "red"})
    with pytest.raises(KeyError):
        widget.colour_by({"missing": "#000000"})
    assert widget.colours == {first: "#d7301f", second: "#FFF"}
    widget.select(second)
    widget.scene = {**scene, "objects": [obj for obj in scene["objects"] if obj["id"] != second]}
    assert widget.colours == {first: "#d7301f"} and widget.selected_surface == ""
    widget.colour_by(None)
    assert widget.colours == {}
    widget.fit(include_context=True)
    assert sent == [{"type": "fit", "include_context": True}]
    widget.close()


def test_widget_colours_by_value_with_checked_inputs():
    import pytest
    from epsm_viewer import scene_widget

    scene = validate_scene(json.loads((FIXTURES / "core-facade-scene.json").read_text()))
    first = scene["objects"][0]["id"]
    widget = scene_widget(scene)
    widget.colour_by({first: "#000000"})
    widget.colour_by_value({first: 120}, label="Heating demand", unit="kWh/m²", range=(50, 200))
    assert widget.colours == {}
    assert widget.results == {
        "values": {first: 120.0},
        "key": "id",
        "label": "Heating demand",
        "unit": "kWh/m²",
        "range": [50.0, 200.0],
    }
    for bad in ({first: float("nan")}, {first: "1"}, {first: True}):
        with pytest.raises(ValueError):
            widget.colour_by_value(bad)
    with pytest.raises(ValueError):
        widget.colour_by_value({first: 1}, range=(2, 1))
    widget.colour_by(None)
    assert widget.results == {} and widget.colours == {}
    widget.close()


def test_widget_printout_names_the_scene_and_the_next_step():
    from epsm_viewer import scene_widget

    scene = validate_scene(json.loads((FIXTURES / "core-facade-scene.json").read_text()))
    widget = scene_widget(scene)
    widget.select(scene["objects"][0]["id"])
    text = repr(widget)
    assert f"{len(scene['objects'])} objects" in text
    assert scene["objects"][0]["id"] in text and "colour_by_value" in text
