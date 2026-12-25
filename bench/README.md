# Benchmarks

`npm run bench` builds the library and runs each case in [cases.js](./cases.js) against both the build in `dist/` and RGX 15.0.0, the release that made deeply nested resolution, nested wrappers and lexing much faster. 15.0.0 is installed from npm as the `rgx-baseline` dev dependency (an alias of `@ptolemy2002/rgx@15.0.0`), so both versions run in the same process on the same machine. That makes the comparison a ratio, which holds up on CI machines of any speed, where absolute times wouldn't.

For each case, both versions are warmed up, then timed over a number of rounds, alternating which one goes first. The median time of each is compared, and the run fails (exit code 1) if any case takes more than its maximum ratio of the time 15.0.0 takes. The default maximum is 1.5x. A case can set its own `maxRatio` for a known slowdown, which should be tracked in [PENDING_MINOR_CHANGES.md](../PENDING_MINOR_CHANGES.md) and lowered once fixed.

## Options

`node bench/run.js` runs the benchmarks without building first. It takes:

- `--max-ratio <n>` (or the `RGX_BENCH_MAX_RATIO` environment variable): the default maximum ratio. Defaults to `1.5`.
- `--rounds <n>` (or `RGX_BENCH_ROUNDS`): the number of timed rounds per version. Defaults to `15`.
- `--filter <text>`: only run the cases whose name contains the text.
- `--json <path>`: also write the results to a JSON file.

When `GITHUB_STEP_SUMMARY` is set, as it is in GitHub Actions, a table of the results is added to the job summary.

## Adding a case

A case is an object with a `name`, the number of `iterations` per round (enough for a round to take at least a few milliseconds), an optional `maxRatio`, and a `run(lib)` function that does any setup with the given library module and returns the function to time. It can only use APIs that exist in 15.0.0 and mean the same thing there, since the same code runs against both versions.
