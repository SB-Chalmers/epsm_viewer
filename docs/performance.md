# Performance

The viewer should keep a 1,000-building portfolio interactive in both the
notebook widget and Studio. This page records how that is measured and the
current results.

## Budget

`npm run test:browser` includes the budget test, so release verification
checks it. For a 1,000-building portfolio:

| Measure | Budget | Why |
| --- | --- | --- |
| `drawCalls` | at most 10 | Draw calls must not grow with the number of objects |
| `idleFramesPerSecond` | 0 | A still view must not use the CPU or GPU |
| `mountMs` | at most 5,000 | From scene to first frame, on a CI runner |
| `frameMs` | at most 1,500 | One software-rendered frame, on a CI runner |
| `pickMs` | at most 50 | A click must feel immediate |

The time limits allow about three times the values measured in a 4-core
container, because CI runners are slower and SwiftShader renders on the CPU.
On a laptop GPU the same portfolio should orbit at 30 frames per second or
more; this has not yet been measured on real hardware.

## How to measure

```sh
npm run build
npm run bench                               # 1,000 buildings, with the budget
EPSM_BENCHMARK_BUILDINGS=100 npm run bench  # a quicker check, with the budget
EPSM_BENCHMARK_BUILDINGS=5000 npm run bench # larger runs only report
```

The benchmark builds a synthetic portfolio with
[`tests/benchmark/portfolio.mjs`](../tests/benchmark/portfolio.mjs). Each
building is a three-storey block with one wall per facade and storey, two
windows per wall, a floor per storey and a roof: 40 objects and 200 triangles.
A 1,000-building scene has 40,000 objects and 200,000 triangles (10.6 MB of
JSON).

[`tests/browser/benchmark.spec.ts`](../tests/browser/benchmark.spec.ts) mounts
the scene in [`tests/benchmark.html`](../tests/benchmark.html) and reports:

| Measure | Meaning |
| --- | --- |
| `mountMs` | Time for `mountViewer` to return, including triangulation |
| `drawCalls` | WebGL draw calls in one frame while the camera moves |
| `frameMs` | Time to draw one frame while the camera moves, including GPU work |
| `idleFramesPerSecond` | Frames drawn during one second with no input |
| `pickMs` | Time from a click to the selection callback |

`pickMs` is the median of the clicks that hit a building. The first click also
builds the picking hierarchy, about 115 ms in Node.js for 200,000 triangles.

The browser tests run Chromium with SwiftShader, a software renderer, so
`frameMs` is much slower than on a real GPU. Use it to compare builds on the
same machine. Draw calls and idle frames do not depend on the machine.

## Baseline

Measured on 14 December 2026 at `dev` after #20, in a 4-core cloud container
with SwiftShader, at 1280 × 720:

| Buildings | Objects | `mountMs` | `drawCalls` | `frameMs` | `idleFramesPerSecond` | `pickMs` |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 4,000 | 561 | 12,003 | 243 | 4 | 5 |
| 1,000 | 40,000 | 3,883 | 120,003 | 2,334 | 1 | 31 |

In the baseline each surface had its own mesh, material and edge object, so
draw calls grew by three per object. The viewer also redrew every frame when
nothing changed, which kept the CPU busy while idle. It now draws a frame only
after a camera, filter, selection or size change, and while orbit damping settles.

## Results

Same machine and settings as the baseline, 1,000 buildings unless noted.

| Change | `mountMs` | `drawCalls` | `frameMs` | `idleFramesPerSecond` | `pickMs` |
| --- | --- | --- | --- | --- | --- |
| Baseline | 3,883 | 120,003 | 2,334 | 1 | 31 |
| Shared batches and merged edges (#7) | 1,822 | 6 | 493 | 3 | 18 |
| Render on demand (#8) | 1,755 | 6 | 489 | 0 | 18 |
| Picking with a BVH (#9) | 1,542 | 6 | 468 | 0 | 5 |

## Notebook transfer (#10)

The widget sends polygon coordinates as binary buffers instead of JSON lists.
For the 1,000-building portfolio rotated by 17° so that coordinates are not
whole numbers, the kernel prepares 13.2 MB instead of 19.2 MB, in about 150 to
350 ms instead of about 400 ms. For the unrotated portfolio, the frontend reads
it in 66 ms instead of 116 ms (Node.js). Core scenes gain less: in the Core
facade and context scenes most bytes are object metadata such as `epjson` and
`layers`, and the payload shrinks by about 10%.
