# Release notes

## Unreleased

- A Python API reference is built from the docstrings with Sphinx (`docs/conf.py`,
  `docs/index.rst`, the new `docs` extra). Pull-request checks build it with `-W`
  (#16).

- `ViewerHandle` and the notebook widget print one short line that ends with the
  next step, for example `close()` or `colour_by_value(...)` (#15).

### Renamed or removed

The old alias is gone; use the new name (#15).

| Old | Use instead |
| --- | --- |
| `ViewerHandle.setSelection(id)` (JavaScript) | `ViewerHandle.select(id)` |

## 0.1.0

First release: the browser package and the Python helpers `write_scene`,
`view_scene`, `ViewerHandle` and `scene_widget`. Files are attached to the
[GitHub releases](https://github.com/SB-Chalmers/epsm_viewer/releases).
