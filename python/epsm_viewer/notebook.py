# File: notebook.py
# Purpose: Lazy optional notebook display for loaded neutral polygon scenes.
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Sanjay Somanath
# License: MIT; see the project-root LICENSE.
# Author: Sanjay Somanath <sanjay.somanath@chalmers.se>
# Computational Sustainable Design Group, Chalmers University of Technology
# Date created: 2026-10-20 (extracted from Core notebook.py; attribution retained)
# Date modified: 2026-12-14
"""Optional widget display; no notebook dependency or asset read occurs on import."""

import math
import re
from pathlib import Path

from .scene import validate_scene
from .transfer import encode_scene

_HEX = re.compile(r"#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})")


def _widget_type():
    """Load optional notebook dependencies only when display is requested."""
    try:
        import anywidget
        import traitlets
    except ImportError as error:
        raise ImportError("Install epsm_viewer[notebook] to display embedded 3D scenes") from error

    class SceneWidget(anywidget.AnyWidget):
        """Notebook host for the shared viewer scene API.

        ``scene`` stays in the kernel. The frontend receives it packed by
        ``encode_scene``: JSON metadata plus binary coordinate buffers. The
        methods mirror the browser ``ViewerHandle``: ``select``, ``colour_by``,
        ``colour_by_value`` and ``fit``; assigning ``scene`` is ``setScene``.
        """

        _esm = Path(__file__).with_name("assets") / "widget.js"
        scene = traitlets.Dict()
        _scene_format = traitlets.Unicode("").tag(sync=True)
        _scene_meta = traitlets.Dict().tag(sync=True)
        _scene_coordinates = traitlets.Bytes(b"").tag(sync=True)
        _scene_rings = traitlets.Bytes(b"").tag(sync=True)
        height = traitlets.Int(600, min=200, max=4000).tag(sync=True)
        selected_surface = traitlets.Unicode("").tag(sync=True)
        colours = traitlets.Dict().tag(sync=True)
        results = traitlets.Dict().tag(sync=True)

        @traitlets.validate("scene")
        def _validate_scene(self, proposal):
            return validate_scene(proposal["value"])

        def _ids(self):
            return {obj["id"] for obj in self.scene.get("objects", [])}

        @traitlets.validate("colours")
        def _validate_colours(self, proposal):
            colours = dict(proposal["value"])
            ids = self._ids()
            for key, colour in colours.items():
                if key not in ids:
                    raise KeyError(f"Unknown scene object {key}")
                if not isinstance(colour, str) or not _HEX.fullmatch(colour):
                    raise ValueError(f"Colour for {key} must be a hex string such as '#d7301f'")
            return colours

        def __repr__(self):
            count = len(self.scene.get("objects", []))
            selected = self.selected_surface or None
            return (f"SceneWidget({count} objects, selected={selected!r}). "
                    "Next: colour_by_value(results, label=..., unit=...) to colour buildings by a result.")

        def select(self, object_id):
            """Select one object by ID, or clear the selection with None.

            Raises
            ------
            KeyError
                The ID is not in the current scene.
            """
            if object_id is not None and object_id not in self._ids():
                raise KeyError(f"Unknown scene object {object_id}")
            self.selected_surface = object_id or ""

        def colour_by(self, colours):
            """Colour objects by ID with hex colours such as ``'#d7301f'``.

            Objects not listed keep their default colour; None restores every
            default. Unknown IDs raise KeyError and malformed colours ValueError,
            before anything changes.
            """
            self.colours = {} if colours is None else colours
            self.results = {}

        def colour_by_value(self, values, *, key="id", label="", unit="", range=None):
            """Colour objects by a numeric result on one light-to-dark scale, with a legend.

            Parameters
            ----------
            values : dict
                Result per object ID, or per value of the metadata field ``key``.
            key : str, optional
                ``"id"`` (default) for object IDs, or a metadata field such as
                ``"building_id"`` so that one value colours a whole building.
            label, unit : str, optional
                Legend text, such as ``"Heating demand"`` and ``"kWh/m²"``.
            range : tuple of float, optional
                Values at the light and dark ends. Defaults to the smallest and
                largest value. Fix it to compare renovation packages on one scale.

            Notes
            -----
            Building objects without a value are grey; context keeps its colour.
            ``colour_by(None)`` clears the colours and the legend.

            Raises
            ------
            ValueError
                A value is not a finite number, or the range is not low < high.
            """
            data = {}
            for name, value in values.items():
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    raise ValueError(f"Value for {name} must be a finite number")
                if not math.isfinite(value):
                    raise ValueError(f"Value for {name} must be a finite number")
                data[str(name)] = float(value)
            result = {"values": data, "key": key, "label": label, "unit": unit}
            if range is not None:
                low, high = (float(bound) for bound in range)
                if not (math.isfinite(low) and math.isfinite(high) and low < high):
                    raise ValueError("Range must be two finite numbers, low then high")
                result["range"] = [low, high]
            with self.hold_sync():
                self.colours = {}
                self.results = result

        def fit(self, include_context=False):
            """Fit the camera to the building, or also to its context."""
            self.send({"type": "fit", "include_context": bool(include_context)})

        @traitlets.observe("scene")
        def _pack_scene(self, change):
            packed = encode_scene(change["new"])
            with self.hold_sync():
                self._scene_format = packed["format"]
                self._scene_meta = packed["meta"]
                self._scene_coordinates = packed["coordinates"]
                self._scene_rings = packed["rings"]
                # Colours and selection for removed objects are dropped, as in the browser.
                ids = self._ids()
                self.colours = {key: value for key, value in self.colours.items() if key in ids}
                if self.selected_surface not in ids:
                    self.selected_surface = ""

    return SceneWidget


def scene_widget(scene, *, height=600):
    """Display a loaded scene in an independent optional notebook widget.

    Parameters
    ----------
    scene : dict
        Loaded finite ``epsm.scene/1`` values. Nested values are detached so
        changing the caller's dictionary does not mutate the widget's scene.
    height : int, optional
        Display height in CSS pixels, from 200 to 4000; default 600.

    Returns
    -------
    anywidget.AnyWidget
        Scene, height, selected_surface and colours are synchronized with the
        frontend. ``select``, ``colour_by`` and ``fit`` match the browser
        ViewerHandle. Close the widget to release frontend resources.

    Raises
    ------
    ImportError
        Optional dependencies are missing; install ``epsm_viewer[notebook]``.
    ValueError, TypeError
        The scene is malformed/nonfinite or height is outside the supported range.

    Notes
    -----
    Reads the packaged widget asset on this explicit call. No output files,
    server, engine, browser launch or Core import is needed. The scene travels
    through the notebook kernel, with polygon coordinates as binary buffers,
    and the frontend requires no CDN download.

    Examples
    --------
    With the notebook extra installed and an already loaded ``scene``::

        widget = scene_widget(scene, height=500)
        display(widget)
        widget.colour_by({scene["objects"][0]["id"]: "#d7301f"})
        widget.select(scene["objects"][0]["id"])
        widget.fit(include_context=True)
        widget.close()
    """
    data = validate_scene(scene)
    if isinstance(height, bool) or not isinstance(height, int) or not 200 <= height <= 4000:
        raise ValueError("Widget height must be an integer from 200 to 4000 CSS pixels")
    return _widget_type()(scene=data, height=height)
