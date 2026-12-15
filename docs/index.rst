EPSM Viewer Python API reference
================================

Start with the `README <https://github.com/SB-Chalmers/epsm_viewer#readme>`_ and the
`examples <https://github.com/SB-Chalmers/epsm_viewer/tree/main/examples>`_. This
reference covers the Python helpers that write a scene, open it in a browser or
show it in a notebook. The browser package is described in its TypeScript
declarations (``dist/index.d.ts``).

Writing and opening scenes
--------------------------

.. autofunction:: epsm_viewer.write_scene

.. autofunction:: epsm_viewer.view_scene

.. autoclass:: epsm_viewer.ViewerHandle
   :members: close

Notebooks
---------

.. autofunction:: epsm_viewer.scene_widget
