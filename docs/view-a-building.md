# Look at a building and its results

This page is for researchers who want to check a model by eye: see a building in
3D in a notebook, colour it by a result, see which storeys of a mixed-use
building got which use, and know what the same viewer shows in EPSM Studio.

The viewer only displays. EPSM Core makes the geometry and the modelling
packages make the results; nothing you do in the viewer changes the model.

The steps that need no database run as a test
(`tests/python/test_view_a_building_doc.py`). The step that makes a building
needs EPSM Core and is skipped when Core is not installed.

## Install

```sh
python -m pip install "epsm_viewer[notebook]"
```

The `notebook` extra adds the Jupyter widget. Without it you can still write a
scene to a folder or open it in a browser.

## Show a building in a notebook

Every Core building, and every `epsm.Building`, exports its geometry as a scene
with `scene()`. Weather, constructions and an engine are not needed for this.

```python
from epsm_core import Building, Footprint
from epsm_viewer import scene_widget

building = Building.from_footprint(Footprint.rectangle(12, 8), storeys=2, storey_height_m=3)
scene = building.scene()
widget = scene_widget(scene, height=500)
widget  # the last line of a cell displays it
```

Drag to orbit, scroll to zoom and click a surface to see its identity, zone,
area and construction. From Python, `widget.select(surface_id)` picks a
surface, `widget.colour_by({surface_id: "#d7301f"})` highlights one, and
`widget.fit(include_context=True)` frames the building with its neighbours.
Close the widget with `widget.close()` when you are done.

Outside a notebook, `view_scene(scene)` opens the same view in a browser through
a local server, and `write_scene(scene, folder)` writes a stand-alone copy you
can share.

## Colour by a result

`colour_by_value` colours objects by a number on one light-to-dark scale and
adds a legend. Keys are object IDs, or the values of a metadata field. Every
surface in a Core scene carries its `zone`, so a per-zone result colours each
storey:

```python
heating = {"main_main_0": 96.0, "main_main_1": 74.0}  # kWh/m², one value per zone
widget.colour_by_value(heating, key="zone", label="Heating demand", unit="kWh/m²", range=(50, 150))
```

To compare renovation packages, colour each package's result with the same
`range`, so the same colour means the same value. Objects with no value turn
grey and the legend says "No value". `widget.colour_by(None)` clears the
colours and the legend.

## See the zone uses of a mixed-use building

With stacked zoning (`ModelPolicy(zoning="stacked")` in EPSM), a building whose
energy declaration lists several uses gets one use per storey, split by the
declaration's heated-area shares. Core reports each zone's use in the scene, and the viewer's **Zone uses**
overlay colours the surfaces by it, with a legend. The storey list names each
storey's use too, for example "Storey 0 (non-residential)".

Making such a building needs a database record:

<!-- not run: needs a database record -->
```python
from epsm.record_assembly import EPSMBuilding, ModelPolicy

model, _ = EPSMBuilding.from_record(
    record, weather="gothenburg.epw", policy=ModelPolicy(zoning="stacked")
)
scene = model.spec.scene()
```

A scene can be saved as JSON and looked at later without EPSM. Here a saved
scene of a three-storey building, a shop below two storeys of flats, is
loaded and its zone uses listed:

```python
import json
from pathlib import Path

from epsm_viewer import scene_widget

mixed = json.loads(Path("stacked-zoning-scene.json").read_text(encoding="utf-8"))
for name, zone in sorted(mixed["report"]["zones"].items()):
    print(name, zone["zone_use"]["occupancy_category"])

widget = scene_widget(mixed, height=500)
```

Tick **Overlays → Zone uses** in the side panel to colour the storeys. The
overlay is greyed out for scenes without zone uses, and colours you set with
`colour_by` stay on top of it. Zones are never drawn by hand: they come from
the database record.

## In EPSM Studio and other web apps

EPSM Studio uses the same viewer in the browser. On the Buildings step its 3D preview shows the
selected buildings and their neighbours as simple blocks and selects a building
when you click it. That preview is a sketch for choosing buildings. It is not
the model a study runs, which comes from EPSM Core.

Studio still bundles viewer 0.1.0; its move to the npm package
`@sb-chalmers/epsm-viewer` is planned in
[epsm_studio#69](https://github.com/SB-Chalmers/epsm_studio/issues/69).
A web app mounts the viewer on an element and drives it with the same
operations as the notebook widget:

```ts
import {mountViewer} from '@sb-chalmers/epsm-viewer';

const viewer = mountViewer(element, scene, {
  height: '540px',
  onSelect: selection => showDetails(selection?.metadata.building_id),
});
viewer.colourByValue(results, {key: 'building_id', label: 'Heating demand', unit: 'kWh/m²'});
viewer.dispose(); // when the page or component goes away
```

With `key: 'building_id'`, one value colours every surface of a building, so a
site with many buildings can be coloured by each building's result. The
**Zone uses** overlay works the same way in the browser as in a notebook, for
any scene from Core that reports zone uses. Studio's block preview has none. See
the [guide](guide.md) for every operation and the scene format.
