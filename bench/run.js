#!/usr/bin/env node
// Runs the benchmark cases in ./cases.js against the current build (./dist)
// and the 15.0.0 baseline (the "rgx-baseline" dev dependency), in the same
// process, alternating between them, and compares the median times. Exits
// with code 1 if any case is slower than the baseline by more than the
// allowed ratio. See bench/README.md.

const fs = require("fs");
const path = require("path");
const cases = require("./cases");

function parseArgs(argv) {
    const args = {
        maxRatio: Number(process.env.RGX_BENCH_MAX_RATIO ?? 1.5),
        rounds: Number(process.env.RGX_BENCH_ROUNDS ?? 15),
        filter: null,
        json: null,
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        const next = () => {
            const value = argv[++i];
            if (value === undefined) throw new Error(`Missing value for ${arg}`);
            return value;
        };

        if (arg === "--max-ratio") args.maxRatio = Number(next());
        else if (arg === "--rounds") args.rounds = Number(next());
        else if (arg === "--filter") args.filter = next().toLowerCase();
        else if (arg === "--json") args.json = next();
        else if (arg === "--help" || arg === "-h") {
            console.log("Usage: node bench/run.js [--max-ratio 1.5] [--rounds 15] [--filter text] [--json out.json]");
            process.exit(0);
        } else throw new Error(`Unknown argument: ${arg}`);
    }

    if (!(args.maxRatio > 0)) throw new Error("--max-ratio must be a positive number");
    if (!(Number.isInteger(args.rounds) && args.rounds > 0)) throw new Error("--rounds must be a positive integer");
    return args;
}

function loadLibraries() {
    const distPath = path.resolve(__dirname, "../dist/index.js");
    if (!fs.existsSync(distPath)) {
        throw new Error("No build found in dist/. Run `npm run build` first (or use `npm run bench`, which builds).");
    }

    let baseline;
    try {
        baseline = require("rgx-baseline");
    } catch (e) {
        throw new Error("The rgx-baseline dev dependency (@ptolemy2002/rgx@15.0.0) isn't installed. Run `pnpm install`.");
    }

    return { current: require(distPath), baseline };
}

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Returns the average time of one call, in milliseconds, over `iterations` calls.
function timeRound(fn, iterations) {
    const start = process.hrtime.bigint();
    for (let i = 0; i < iterations; i++) fn();
    return Number(process.hrtime.bigint() - start) / 1e6 / iterations;
}

function runCase(benchCase, libs, rounds) {
    const fns = {
        current: benchCase.run(libs.current),
        baseline: benchCase.run(libs.baseline),
    };

    // Warm up both, so the JIT has seen each before measuring.
    for (let i = 0; i < 3; i++) {
        timeRound(fns.baseline, benchCase.iterations);
        timeRound(fns.current, benchCase.iterations);
    }

    const samples = { current: [], baseline: [] };
    for (let i = 0; i < rounds; i++) {
        // Alternate the order, so neither side always runs right after the other.
        const order = i % 2 ? ["current", "baseline"] : ["baseline", "current"];
        for (const side of order) samples[side].push(timeRound(fns[side], benchCase.iterations));
    }

    const current = median(samples.current);
    const baseline = median(samples.baseline);
    return { name: benchCase.name, current, baseline, ratio: current / baseline };
}

function formatMs(ms) {
    return ms >= 1 ? `${ms.toFixed(2)}ms` : `${(ms * 1000).toFixed(1)}µs`;
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    const libs = loadLibraries();
    const selected = cases.filter((c) => !args.filter || c.name.toLowerCase().includes(args.filter));
    if (selected.length === 0) throw new Error(`No benchmark case matches "${args.filter}"`);

    console.log(`Comparing the current build with 15.0.0 (${args.rounds} rounds, failing above ${args.maxRatio}x unless a case allows more)\n`);

    const results = [];
    for (const benchCase of selected) {
        const result = runCase(benchCase, libs, args.rounds);
        // A case can allow more than the default, for a slowdown that is known and tracked.
        result.maxRatio = benchCase.maxRatio ?? args.maxRatio;
        result.passed = result.ratio <= result.maxRatio;
        results.push(result);
        console.log(
            `${result.passed ? "ok  " : "FAIL"} ${result.name}: ` +
            `${formatMs(result.current)} vs ${formatMs(result.baseline)} (${result.ratio.toFixed(2)}x, max ${result.maxRatio}x)`
        );
    }

    const failed = results.filter((r) => !r.passed);

    if (args.json) {
        fs.writeFileSync(args.json, JSON.stringify({ maxRatio: args.maxRatio, rounds: args.rounds, results }, null, 2) + "\n");
    }

    if (process.env.GITHUB_STEP_SUMMARY) {
        const rows = results.map((r) =>
            `| ${r.passed ? "✅" : "❌"} | ${r.name} | ${formatMs(r.current)} | ${formatMs(r.baseline)} | ${r.ratio.toFixed(2)}x | ${r.maxRatio}x |`
        );
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
            "## Benchmarks against 15.0.0",
            "",
            `Fails when a case takes more than its maximum ratio of the time it takes in 15.0.0 (${args.maxRatio}x unless the case allows more).`,
            "",
            "| | Case | Current | 15.0.0 | Ratio | Max |",
            "| --- | --- | --- | --- | --- | --- |",
            ...rows,
            "",
        ].join("\n"));
    }

    if (failed.length > 0) {
        console.error(`\n${failed.length} case(s) were slower than allowed compared to 15.0.0.`);
        process.exitCode = 1;
    } else {
        console.log("\nAll cases are within their allowed ratio of 15.0.0.");
    }
}

try {
    main();
} catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
}
