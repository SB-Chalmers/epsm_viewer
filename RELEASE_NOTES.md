# Release notes

## Unreleased

- A Python API reference is built from the docstrings with Sphinx (`docs/conf.py`,
  `docs/index.rst`, the new `docs` extra). Pull-request checks build it with `-W`
  (#16).

- Core's new geometry shows as intended (#13). Attic and basement storeys are named in
  the storey list, for example "Storey 2 (heated attic)". Clicking one pane of a measured
  window that Core split into several highlights the whole window, and the details give
  its pane count. Facade and wall offsets need nothing new. A Core scene with all three
  is a test fixture. Drawn thermal zones wait for Core.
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
