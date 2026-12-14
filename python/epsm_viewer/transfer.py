# File: transfer.py
# Purpose: Pack scene polygons into binary buffers for notebook transfer.
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Sanjay Somanath
# License: MIT; see the project-root LICENSE.
# Author: Sanjay Somanath <sanjay.somanath@chalmers.se>
# Computational Sustainable Design Group, Chalmers University of Technology
# Date created: 2026-12-14
# Date modified: 2026-12-14
"""Binary scene transfer between the notebook kernel and the widget frontend.

Polygon coordinates make up most of a scene. Sent as JSON lists, every number
is formatted as text in the kernel and parsed again in the browser. Here they
travel as raw buffers instead, which the notebook protocol sends without
re-encoding, and everything else stays JSON:

``meta``
    The scene with ``vertices`` and ``holes`` removed from every object.
``coordinates``
    Little-endian float64 ``x, y, z`` for every ring point, objects in order,
    each object's outer ring before its opening rings. Float64 keeps the exact
    values, so the frontend's planarity and area checks see the producer's data.
``rings``
    Little-endian uint32. For each object: the number of rings, then the point
    count of each ring.

``src/transfer.ts`` decodes the same layout. Nothing here reads files.
"""

import sys
from array import array
from itertools import chain

FORMAT = "epsm.scene.binary/1"


def _little_endian(values):
    if sys.byteorder == "big":
        values.byteswap()
    return values.tobytes()


def encode_scene(scene):
    """Split a validated scene into JSON metadata and two binary buffers.

    Parameters
    ----------
    scene : dict
        Scene already checked by ``validate_scene``; it is not modified.

    Returns
    -------
    dict
        ``format`` (``"epsm.scene.binary/1"``), ``meta`` (dict),
        ``coordinates`` (bytes) and ``rings`` (bytes), as described above.

    Examples
    --------
    For an already validated ``scene``::

        packed = encode_scene(scene)
        assert len(packed["coordinates"]) % 24 == 0
    """
    coordinates = array("d")
    rings = array("I")
    objects = []
    for obj in scene["objects"]:
        polygons = [obj["vertices"], *obj["holes"]]
        rings.append(len(polygons))
        rings.extend(map(len, polygons))
        coordinates.extend(chain.from_iterable(chain.from_iterable(polygons)))
        objects.append(
            {key: value for key, value in obj.items() if key not in ("vertices", "holes")}
        )
    return {
        "format": FORMAT,
        "meta": {**scene, "objects": objects},
        "coordinates": _little_endian(coordinates),
        "rings": _little_endian(rings),
    }
