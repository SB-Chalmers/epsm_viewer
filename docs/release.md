# Building and installing artifacts

EPSM Viewer ships as an npm package, `@sb-chalmers/epsm-viewer`, and a Python
wheel and source archive, `epsm_viewer`. From 0.2.0 a version tag publishes them to
npm and PyPI from the **Release** workflow (`.github/workflows/release.yml`). Release
0.1.0 was only attached to its GitHub release, as `epsm_viewer-0.1.0.tgz`.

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

From the package indexes:

```sh
npm install @sb-chalmers/epsm-viewer
python -m pip install 'epsm_viewer[notebook]'
```

From a GitHub release or a verification run, install the downloaded files:

```sh
npm install ./sb-chalmers-epsm-viewer-X.Y.Z.tgz
python -m pip install './epsm_viewer-X.Y.Z-py3-none-any.whl[notebook]'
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
run **Release verification** on the candidate, merge `dev` into `main` and tag the
merge commit `vX.Y.Z`. The tag starts **Release**, which repeats the verification,
requires the tag to match `VERSION` and `package.json`, and publishes the checked
files:

- the wheel and source archive to PyPI, from the `pypi` environment;
- the npm tarball to npm, from the `npm` environment.

Both use trusted publishing (OpenID Connect), so no long-lived token is stored, and
npm adds a provenance statement. Consumers such as Studio then pin the released
version.

### One-time setup

- In the repository settings, create the environments `pypi` and `npm`. Adding a
  required reviewer makes each upload wait for approval.
- On PyPI, add a pending trusted publisher: project `epsm_viewer`, owner
  `SB-Chalmers`, repository `epsm_viewer`, workflow `release.yml`, environment
  `pypi`. The first tagged release creates the project.
- On npm, create the organisation `sb-chalmers`. npm can only trust a workflow for
  a package that already exists, so the first release needs a granular access token
  that may publish to `@sb-chalmers`, stored as the repository secret `NPM_TOKEN`.
  After that release, add the trusted publisher on the package page (repository
  `SB-Chalmers/epsm_viewer`, workflow `release.yml`, environment `npm`), or run
  `npm trust github @sb-chalmers/epsm-viewer --file release.yml --env npm --allow-publish`.
  Then delete the `NPM_TOKEN` secret and revoke the token.
