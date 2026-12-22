# Release notes

## 0.2.0 (unreleased)

- On a narrow page, such as a phone, the control panel sits under the model instead of
  beside it, and the legends shrink to fit (#46). The layout follows the width the
  viewer is given, not the screen width, so it also works in a narrow notebook pane.
  Below 640 px the model uses the full width; wider viewers look as before.
- [Look at a building and its results](docs/view-a-building.md) is a researcher guide:
  a Core building in a notebook, colouring by a result, the zone uses of a mixed-use
  building, and the same viewer in Studio and other web apps. Its steps run as a test
  (#44).
- A Python API reference is built from the docstrings with Sphinx (`docs/conf.py`,
  `docs/index.rst`, the new `docs` extra). Pull-request checks build it with `-W`
  (#16).

- Core's new geometry shows as intended (#13). Attic and basement storeys are named in
  the storey list, for example "Storey 2 (heated attic)". Clicking one pane of a measured
  window that Core split into several highlights the whole window, and the details give
  its pane count. Facade and wall offsets need nothing new. A Core scene with all three
  is a test fixture.
- Mixed-use buildings show their use bands (#40, #13). A **Zone uses** overlay colours
  building surfaces by the zone use Core reports (needs epsm_core with core#191), with
  a legend, and the storey list names each storey's use, for example
  "Storey 0 (non-residential)". Colours set with `colourBy` stay on top. The overlay is
  disabled for scenes without zone uses. Drawn zones are out of scope: zoning comes from
  database attributes (stacked use zoning).
- `ViewerHandle` and the notebook widget print one short line that ends with the
  next step, for example `close()` or `colour_by_value(...)` (#15).
- Releases are published to npm as `@sb-chalmers/epsm-viewer` and to PyPI as
  `epsm_viewer`, from a tagged **Release** workflow with trusted publishing (#18).
  The npm package used to be named `epsm_viewer` and was only attached to GitHub
  releases: change imports to `from '@sb-chalmers/epsm-viewer'`.

### Renamed or removed

The old names are gone; use the new ones (#15, #18).

| Old | Use instead |
| --- | --- |
| `ViewerHandle.setSelection(id)` (JavaScript) | `ViewerHandle.select(id)` |
| npm package `epsm_viewer` | `@sb-chalmers/epsm-viewer` |

## 0.1.0

First release: the browser package and the Python helpers `write_scene`,
`view_scene`, `ViewerHandle` and `scene_widget`. Files are attached to the
[GitHub releases](https://github.com/SB-Chalmers/epsm_viewer/releases).
