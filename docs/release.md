# Building and installing artifacts

EPSM Viewer ships as an npm tarball and a Python wheel and source archive. They
are attached to GitHub releases; neither is published to a package index. The
npm package is marked `private: true` so that it cannot be published there by
accident.

## Versions

`package.json` owns the version. Change it, the tracked `VERSION` file and the
npm lockfile together. `npm run build` checks that they agree and never rewrites
`VERSION`. Python packaging also refuses a mismatch, and refuses to build without
the prepared browser and widget assets.

A source checkout needs `npm ci && npm run build` before building Python
distributions. A released source archive already contains the assets and can
rebuild its wheel without Node.js.

## Build locally

```sh
npm ci
npm run build
python -m pip install 'setuptools>=77' wheel build
python -m build --no-isolation
npm pack --ignore-scripts --pack-destination dist
python scripts/check-distributions.py
```

The last command checks versions, entry points, assets and license notices in
all three files.

## Install

From a GitHub release:

```sh
gh release download vX.Y.Z --repo SB-Chalmers/epsm_viewer \
  --pattern 'epsm_viewer-X.Y.Z*' --dir viewer-artifacts
npm install ./viewer-artifacts/epsm_viewer-X.Y.Z.tgz
python -m pip install './viewer-artifacts/epsm_viewer-X.Y.Z-py3-none-any.whl[notebook]'
```

Leave out `[notebook]` when only the browser bundle writer and local server are
needed. Artifacts from a **Release verification** run are also downloadable with
`gh run download RUN_ID --name viewer-distributions`; they expire after 14 days.

Installed artifacts contain the renderer, the Python display helpers and the MIT
notices for EPSM, Three.js and three-mesh-bvh. They need neither repository
access nor Core at runtime.

## Release

Releases follow the
[shared branch and release policy](https://github.com/SB-Chalmers/epsm_development/blob/main/docs/branches-and-releases.md):
run **Release verification** on the candidate, merge `dev` into `main`, tag the
merge commit and attach the checked files to the GitHub release. Consumers such
as Studio then pin the released version.
