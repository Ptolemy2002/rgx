# Benchmarks

`npm run bench` builds the library and runs each case in [cases.js](./cases.js) against both the build in `dist/` and the case's baseline: the published version named by its `since`, which is the oldest version with the feature the case measures. Cases for features older than 15.0.0, the release that made deeply nested resolution, nested wrappers and lexing much faster, use 15.0.0. Both versions run in the same process on the same machine, so the comparison is a ratio, which holds up on CI machines of any speed, where absolute times wouldn't.

Baselines are installed from npm into `bench/.baselines/<version>` (ignored by git) the first time a case needs them, so adding a case for a new version needs no change to `package.json`. Their own dependencies are resolved when they are installed, so they can be newer than the ones the version was released with. Delete the folder to reinstall them.

The version in `package.json` is the version that is running. A case whose `since` is the running version or newer is timed but not compared, and can't fail: a newer feature hasn't been released yet, and the running version may not be published yet when its version-bump commit is pushed (comparing a build with its own published version would also be meaningless). Once a later version is running, the case is compared with its `since` version automatically. If the feature ends up released under a different version, update the case's `since`, or installing the baseline fails.

For each compared case, both versions are warmed up, then timed over a number of rounds, alternating which one goes first. The median time of each is compared, and the run fails (exit code 1) if any case takes more than its maximum ratio of the time its baseline takes. The default maximum is 1.5x. A case can set its own `maxRatio` for a known slowdown, which should be tracked in [PENDING_MINOR_CHANGES.md](../PENDING_MINOR_CHANGES.md) and lowered once fixed.

## Options

`node bench/run.js` runs the benchmarks without building first. It takes:

- `--max-ratio <n>` (or the `RGX_BENCH_MAX_RATIO` environment variable): the default maximum ratio. Defaults to `1.5`.
- `--rounds <n>` (or `RGX_BENCH_ROUNDS`): the number of timed rounds per version. Defaults to `15`.
- `--filter <text>`: only run the cases whose name contains the text.
- `--json <path>`: also write the results to a JSON file.

When `GITHUB_STEP_SUMMARY` is set, as it is in GitHub Actions, a table of the results is added to the job summary.

## Adding a case

A case is an object with:

- `name`: what it measures.
- `since`: the version to compare with, as `x.y.z`: the oldest version with the feature, but no older than 15.0.0. For a feature that isn't released yet, the version it is expected to ship in.
- `iterations`: the number of calls per round, enough for a round to take at least a few milliseconds.
- `maxRatio` (optional): a higher maximum ratio, for a known slowdown.
- `run(lib)`: does any setup with the given library module and returns the function to time. It can only use APIs that exist in the `since` version and mean the same thing there, since the same code runs against both versions.

When you add a feature that is worth guarding, add a case for it with `since` set to the version it will ship in.
