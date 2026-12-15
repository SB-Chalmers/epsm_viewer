# Contributing to EPSM Viewer

Thank you for helping. Follow the
[EPSM developer handbook](https://github.com/SB-Chalmers/epsm_development/blob/dev/CONTRIBUTING.md)
for branches, tests, writing, licensing and releases. This page adds what is
specific to the viewer.

## Issues first

Every change starts with an issue, and every pull request fixes one or more issues.

1. Open or find an issue, using a bug report or feature request template, and give
   it a kind label from the shared EPSM label set.
2. Add it to this package's roadmap issue (#19).
3. Branch from `dev` with a descriptive name, such as `feature/<what-it-does>`.
4. Open a pull request into `dev` and link each issue it resolves with `Closes #123`.
5. After the merge into `dev`, close the issue by hand with a comment that names the
   pull request. GitHub closes linked issues on its own only on `main`.

The steps and the labels are in
[issues, pull requests and labels](https://github.com/SB-Chalmers/epsm_development/blob/dev/docs/branches-and-releases.md#issues-pull-requests-and-labels).

## What belongs here

The viewer displays scenes that other packages have already produced: it draws,
selects, filters and colours `epsm.scene/1` objects in a browser or notebook.

- Physical geometry and model rules belong to their owning library, usually
  EPSM Core. Do not add Core as a runtime dependency.
- Application adapters belong to Studio.
- Display never fetches, saves or simulates on its own.

## Make a change

1. Open an issue that describes the change, and add it to the viewer's
   roadmap issue.
2. Start a `feature/<what-it-does>` branch from `dev`.
3. Write a test first, then the change, then update the docs and examples.
4. Open a pull request into `dev`.

## Check a change

```sh
npm ci
npm test                          # Build, then geometry and version checks
npm run test:browser              # Rendering in Chromium, with the performance budget
python -m pip install -e '.[notebook]' pytest
python -m pytest tests/python     # Python display helpers and packaging
```

Build and inspect both the npm and Python artifacts when packaging changes; see
[building and installing artifacts](docs/release.md). If a browser or notebook
check cannot run, say so in the pull request: it counts as not checked.
