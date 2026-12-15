# epsm_viewer guide

Run commands from the repository root unless stated otherwise.

An embeddable TypeScript viewer for building geometry and its inspection evidence.
It serves EPSM Studio, teaching notebooks and other consumers of loaded metric
scenes. Versioned releases are listed in the
[GitHub repository](https://github.com/SB-Chalmers/epsm_viewer/releases).

The viewer owns rendering, polygon triangulation, window cutouts, selection,
camera controls, display filters and resource cleanup. Core owns physical geometry
and its scene exports. Studio owns web adapters, forms, authentication, projects
and jobs. This package does not query databases, choose assumptions or simulate.

## Browser use

The npm package `@sb-chalmers/epsm-viewer` exports TypeScript declarations and ESM
modules. From 0.2.0 it is published to npm, so `npm install @sb-chalmers/epsm-viewer`
installs it. The 0.1.0 tarball, named `epsm_viewer`, is attached to its GitHub
release; see [building and installing artifacts](release.md). Three.js
0.180.0 and three-mesh-bvh 0.10.1 are its runtime dependencies.

```ts
import {mountViewer, type Scene} from '@sb-chalmers/epsm-viewer';

// The application supplies a validated scene from its own backend adapter.
const viewer = mountViewer(container, scene as Scene, {
  onSelect: selection => inspect(selection),
  height: '600px',
});
viewer.setScene(updatedScene);
viewer.select('surface-id');
viewer.colourBy({'surface-id': '#d7301f'});
viewer.fit(true); // Include surrounding context.
viewer.dispose(); // Call when the component is unmounted.
```

`mountViewer` creates its own shadow DOM, so multiple instances need no shared
HTML IDs or global styles. It performs no network request. `setScene` validates
the replacement before disposing the current drawing, and keeps the camera
view, the display filters, and the colours and selection of objects that are
still in the scene. Selection events retain the producer's object identity and
physical metadata. `dispose` is idempotent.

## One scene API for both hosts

The browser module and the notebook widget drive the same renderer through the
same four operations. The widget is a thin host: each Python method sets
synchronized state, and the frontend calls the matching `ViewerHandle` method.

| Operation | Browser (`ViewerHandle`) | Notebook (`scene_widget`) |
| --- | --- | --- |
| Replace the scene | `setScene(scene)` | `widget.scene = scene` |
| Select an object, or clear it | `select(id)`, `select(null)` | `widget.select(id)`, `widget.select(None)` |
| Colour objects by ID | `colourBy({id: '#rrggbb'})`, `colourBy(null)` | `widget.colour_by({id: '#rrggbb'})`, `widget.colour_by(None)` |
| Colour objects by a result | `colourByValue(values, options)` | `widget.colour_by_value(values, ...)` |
| Fit the camera | `fit(includeContext)` | `widget.fit(include_context)` |

Colours for `colourBy` are hex strings (`#rgb` or `#rrggbb`). Objects not
listed keep their default colour. Unknown IDs and malformed colours are refused before anything
changes: `RangeError` or `TypeError` in the browser, `KeyError` or `ValueError`
in Python.

## Colour buildings by a result

`colourByValue` colours objects by a number, such as heating demand, embodied
carbon or cost, on one orange scale from light (low) to dark (high), and shows
a legend with the label, unit and range:

```ts
viewer.colourByValue({b1: 182, b2: 95}, {
  key: 'building_id',        // Metadata field the keys refer to; default: object IDs
  label: 'Heating demand',
  unit: 'kWh/m²',
  range: [50, 250],          // Optional; keep it fixed to compare packages
});
```

```python
widget.colour_by_value({"b1": 182, "b2": 95}, key="building_id",
                       label="Heating demand", unit="kWh/m²", range=(50, 250))
```

To compare renovation packages, call it once per package with the same `range`,
so the same colour means the same value. Building objects without a value are
grey and the legend says "No value"; context keeps its own colour. A new scene
is recoloured from the same values. `colourBy(null)` (Python: `colour_by(None)`)
clears the colours and the legend. While values are shown, the details panel
starts with the selected object's value, and the selection event carries it as
`result: {value, label, unit}` (`value` is `null` when the object has none).

The scale has one hue and its lightness only falls from low to high values, so
darker always means more, also for colour-blind readers. Its stops are exported
as `SEQUENTIAL`, and `scaleColour(t)` gives the colour at a position from 0 to 1.

## Scene contract

`epsm.scene/1` contains metres, Z-up coordinates, named polygon objects and opening
rings. Report, diagnostics, source-frame and physical-owner metadata remain plain
JSON. The viewer triangulates those polygons; it does not change physical inputs.
Empty scenes are valid drafts. Unsupported versions, units and invalid drawing
geometry fail explicitly.

Core owns the source schema through `epsm_core.scene.scene_schema()`. The captured
[schema](../tests/fixtures/core-scene.schema.json) and
[draft fixture](../tests/fixtures/core-scene.json) exercise the cross-package contract.
They were generated through the public API of an installed Core **0.8.0** wheel,
from released main `b197e092eb0423de5a9547873a0f596493ab7536` (`v0.8.0`). The
[fixture provenance](../tests/fixtures/core-scene.provenance.json) retains the
synthetic inputs and file hashes. See
[scope and compatibility](../docs/extraction.md).

## Optional Python display

A small Python package from this repository hosts the same bundled viewer. It has
no runtime dependency on Core. Install the built wheel; add the `notebook` extra
for embedded widgets. Python 3.11 or later is required.

```python
from epsm_core import Footprint
from epsm_core.specs import GeometrySpec
from epsm_viewer import view_scene, scene_widget

geometry = GeometrySpec.from_footprint(
    Footprint.rectangle(12, 8), storeys=2, storey_height_m=3
)
scene = geometry.scene()  # Pure Core data export, without weather or an engine.
with view_scene(scene, launch_browser=False) as preview:
    print(preview.url)

# In a notebook with epsm_viewer[notebook] installed:
widget = scene_widget(scene, height=600)
display(widget)
# Close it when finished: widget.close()
```

The browser helper starts an explicitly requested tokenized loopback server and
returns a closeable handle. It serves an immutable allowlist of bundled files.
`write_scene(scene, directory)` writes a standalone bundle without starting a
server and refuses existing directories. `scene_widget` embeds the same renderer
without a loopback connection. Importing the package does none of these things.

The widget keeps `widget.scene` in the kernel and sends the frontend a packed
copy: the scene without polygon coordinates as JSON, plus the coordinates as a
float64 buffer and the ring sizes as a uint32 buffer. Notebooks send buffers
without converting numbers to text, and float64 keeps every coordinate exact.
The layout is described in `epsm_viewer/transfer.py`. Browser hosts that receive
scenes as buffers can use `packScene` and `unpackScene` from the npm package.

## Develop and verify

Use Node.js 22 and npm for the browser package (the package requires at least
Node.js 20.19).

```sh
npm ci
npm test
npm run test:browser
python -m pip install '.[test,notebook]'
python -m pytest tests/python
python -m build
npm pack --ignore-scripts --pack-destination dist
python scripts/check-distributions.py
```

Run `npx playwright install chromium` once when Chromium is not installed. Browser
checks require a local HTTP port and actual WebGL rendering. `npm run build`
generates the offline browser/widget assets. **package.json** owns the version;
tracked `VERSION` and the npm lockfile must agree before the build starts. A
mismatch fails without rewriting either file. Build the Python source archive
and wheel after preparing those assets. The Python build backend checks the
version and resources and never invokes Node. The source archive includes the
prepared assets so its wheel can be rebuilt without Node.

Release verification builds JavaScript once and runs the browser tests, the
performance budget and an npm consumer check. Python 3.11 and 3.13 each test the
installed wheel, including bundled resources and notices. See
[continuous integration](ci.md) and
[building and installing artifacts](release.md).

The tests cover opening area, concave/courtyard geometry, scene validity,
selection, isolated instances, replacement and disposal, bundle access and
notebook state. These are software/geometry checks, not empirical validation of
a building-energy model.

## License and provenance

EPSM-owned software is [MIT](../LICENSE). Renderer, layout and display-hosting code
were extracted from Core with original attribution retained. Bundled Three.js
keeps its own MIT notice. See [third-party notices](../THIRD_PARTY_NOTICES.md).
