#!/usr/bin/env node
// Runs the benchmark cases in ./cases.js against the current build (./dist)
// and each case's baseline (the published version named by its `since`), in
// the same process, alternating between them, and compares the median times.
// Baselines are installed from npm into bench/.baselines the first time they
// are needed. Exits with code 1 if any case is slower than its baseline by
// more than the allowed ratio. See bench/README.md.

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const cases = require("./cases");

const PACKAGE_NAME = "@ptolemy2002/rgx";
const BASELINES_DIR = path.join(__dirname, ".baselines");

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

function parseVersion(version) {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
    if (!match) throw new Error(`Invalid version "${version}" (expected x.y.z)`);
    return match.slice(1).map(Number);
}

function compareVersions(a, b) {
    const [pa, pb] = [parseVersion(a), parseVersion(b)];
    for (let i = 0; i < 3; i++) {
        if (pa[i] !== pb[i]) return pa[i] - pb[i];
    }
    return 0;
}

function loadCurrent() {
    const distPath = path.resolve(__dirname, "../dist/index.js");
    if (!fs.existsSync(distPath)) {
        throw new Error("No build found in dist/. Run `npm run build` first (or use `npm run bench`, which builds).");
    }
    return require(distPath);
}

// Loads a published version, installing it into bench/.baselines/<version> first if needed.
function loadBaseline(version) {
    const prefix = path.join(BASELINES_DIR, version);
    const packageDir = path.join(prefix, "node_modules", ...PACKAGE_NAME.split("/"));
    const packageJson = path.join(packageDir, "package.json");

    const installed = fs.existsSync(packageJson) && JSON.parse(fs.readFileSync(packageJson, "utf8")).version === version;
    if (!installed) {
        console.log(`Installing ${PACKAGE_NAME}@${version} into ${path.relative(process.cwd(), prefix)}`);
        fs.mkdirSync(prefix, { recursive: true });
        try {
            execFileSync("npm", [
                "install", "--prefix", prefix, "--no-save", "--no-package-lock", "--no-audit", "--no-fund",
                "--ignore-scripts", "--loglevel", "error", `${PACKAGE_NAME}@${version}`,
            ], { stdio: ["ignore", "inherit", "inherit"], shell: process.platform === "win32" });
        } catch (e) {
            throw new Error(`Couldn't install ${PACKAGE_NAME}@${version}. Is it published? If the case's feature was released under another version, fix its \`since\`.`);
        }
    }

    return require(packageDir);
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

function runCase(benchCase, current, baseline, rounds) {
    const sides = { current: benchCase.run(current) };
    if (baseline) sides.baseline = benchCase.run(baseline);
    const names = Object.keys(sides);

    // Warm up each side, so the JIT has seen it before measuring.
    for (let i = 0; i < 3; i++) {
        for (const side of names) timeRound(sides[side], benchCase.iterations);
    }

    const samples = Object.fromEntries(names.map((side) => [side, []]));
    for (let i = 0; i < rounds; i++) {
        // Alternate the order, so neither side always runs right after the other.
        const order = i % 2 ? [...names].reverse() : names;
        for (const side of order) samples[side].push(timeRound(sides[side], benchCase.iterations));
    }

    const result = { name: benchCase.name, since: benchCase.since, current: median(samples.current) };
    if (baseline) {
        result.baseline = median(samples.baseline);
        result.ratio = result.current / result.baseline;
    }
    return result;
}

function formatMs(ms) {
    return ms >= 1 ? `${ms.toFixed(2)}ms` : `${(ms * 1000).toFixed(1)}µs`;
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    const version = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8")).version;
    const current = loadCurrent();
    const selected = cases.filter((c) => !args.filter || c.name.toLowerCase().includes(args.filter));
    if (selected.length === 0) throw new Error(`No benchmark case matches "${args.filter}"`);
    for (const c of selected) parseVersion(c.since);

    console.log(
        `Comparing the current build (${version}) with the version each case was added in ` +
        `(${args.rounds} rounds, failing above ${args.maxRatio}x unless a case allows more)\n`
    );

    const baselines = new Map();
    const results = [];
    for (const benchCase of selected) {
        // A case from the running version or newer has no baseline to compare
        // with: a newer feature isn't released yet, and the running version
        // may not be published yet when its version-bump commit is pushed
        // (comparing a build with its own published version would also be
        // meaningless). Such cases are timed but not compared.
        const released = compareVersions(benchCase.since, version) < 0;
        if (released && !baselines.has(benchCase.since)) baselines.set(benchCase.since, loadBaseline(benchCase.since));

        const result = runCase(benchCase, current, released ? baselines.get(benchCase.since) : null, args.rounds);
        if (released) {
            // A case can allow more than the default, for a slowdown that is known and tracked.
            result.maxRatio = benchCase.maxRatio ?? args.maxRatio;
            result.passed = result.ratio <= result.maxRatio;
            console.log(
                `${result.passed ? "ok  " : "FAIL"} ${result.name}: ${formatMs(result.current)} vs ` +
                `${formatMs(result.baseline)} in ${result.since} (${result.ratio.toFixed(2)}x, max ${result.maxRatio}x)`
            );
        } else {
            result.passed = true;
            console.log(`new  ${result.name}: ${formatMs(result.current)} (not compared, since ${result.since} is the current version or newer)`);
        }
        results.push(result);
    }

    const failed = results.filter((r) => !r.passed);

    if (args.json) {
        fs.writeFileSync(args.json, JSON.stringify({ version, maxRatio: args.maxRatio, rounds: args.rounds, results }, null, 2) + "\n");
    }

    if (process.env.GITHUB_STEP_SUMMARY) {
        const rows = results.map((r) => r.ratio === undefined
            ? `| 🆕 | ${r.name} | ${formatMs(r.current)} | ${r.since} (not compared) | | |`
            : `| ${r.passed ? "✅" : "❌"} | ${r.name} | ${formatMs(r.current)} | ${formatMs(r.baseline)} (${r.since}) | ${r.ratio.toFixed(2)}x | ${r.maxRatio}x |`
        );
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
            `## Benchmarks (current build: ${version})`,
            "",
            `Each case is compared with the version its feature was added in, and fails above its maximum ratio (${args.maxRatio}x unless the case allows more).`,
            "",
            "| | Case | Current | Baseline | Ratio | Max |",
            "| --- | --- | --- | --- | --- | --- |",
            ...rows,
            "",
        ].join("\n"));
    }

    if (failed.length > 0) {
        console.error(`\n${failed.length} case(s) were slower than allowed compared to their baseline.`);
        process.exitCode = 1;
    } else {
        console.log("\nAll compared cases are within their allowed ratio.");
    }
}

try {
    main();
} catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
}
