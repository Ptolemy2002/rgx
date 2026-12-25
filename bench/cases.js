// Benchmark cases. Each case is a function of the library module, so the same
// code runs against the current build and the case's baseline: the published
// version named by `since`, which should be the oldest version with the
// feature the case measures (but no older than 15.0.0, the first version with
// benchmarks in mind). Only use APIs that exist in that version, with the same
// meaning. A case whose `since` is newer than the version in package.json is a
// feature that isn't released yet, so it is timed without a comparison.
//
// A case may set maxRatio to allow more than the default ratio, for a known
// slowdown that is tracked in PENDING_MINOR_CHANGES.md. Lower it once fixed.

function nest(depth, wrap, inner) {
    let token = inner;
    for (let i = 0; i < depth; i++) token = wrap(token, i);
    return token;
}

const LEX_SOURCE = Array.from({ length: 80 }, (_, i) =>
    `let value${i} = (${i} + foo_${i % 7}) * "s${i}";`
).join("\n");

module.exports = [
    {
        // Fixed in 15.0.0: each convertible token level called toRgx() twice.
        name: "nested repeat(group()) resolution, 6 levels",
        since: "15.0.0",
        iterations: 200,
        run(lib) {
            const token = nest(6, (t) => lib.rgxRepeat(lib.rgxGroup({}, [t, "x"]), 1, 3), "a");
            return () => lib.rgxa([token]);
        },
    },
    {
        // Fixed in 15.0.0: nested wrappers resolved their token twice per check.
        name: "nested class wrappers resolution, 6 levels",
        since: "15.0.0",
        iterations: 500,
        run(lib) {
            const token = nest(6, (t) => lib.rgxClassWrapper([t, "b"]), "a");
            return () => lib.rgxa([token]);
        },
    },
    {
        // Sped up in 15.0.0 by resolving "resolve" definitions once.
        name: "lexing ~600 lexemes",
        since: "15.0.0",
        iterations: 5,
        run(lib) {
            const definitions = {
                default: [
                    { id: "keyword", type: "resolve", token: lib.rgxGroup({}, [lib.rgxConstant("word-bound"), ["let", "const"], lib.rgxConstant("word-bound")]), priority: 1 },
                    { id: "identifier", type: "resolve", token: /[A-Za-z_]\w*/ },
                    { id: "number", type: "resolve", token: lib.rgxRepeat(lib.rgxConstant("digit"), 1, null) },
                    { id: "string", type: "resolve", token: /"[^"]*"/ },
                    { id: "operator", type: "resolve", token: ["=", "+", "*", "(", ")", ";"] },
                ],
            };
            return () => lib.rgxLexer(LEX_SOURCE, definitions).consumeAll();
        },
    },
    {
        name: "walker with parts over 200 words",
        since: "15.0.0",
        iterations: 5,
        run(lib) {
            const source = Array.from({ length: 200 }, (_, i) => `w${i}`).join(" ");
            return () => {
                const word = lib.rgxPart(/w\d+/, {
                    afterCapture: (capture, { walker }) => { walker.reduced.push(capture.raw); },
                });
                const space = lib.rgxPart(/ ?/);
                return lib.rgxWalker(source, [word, space], { reduced: [], looping: true }).walk();
            };
        },
    },
    {
        // Every step in a walk is different, so within a walk none of them can reuse a regex compiled for an earlier one.
        name: "walker with 100 distinct steps",
        since: "15.0.0",
        iterations: 20,
        run(lib) {
            const words = Array.from({ length: 100 }, (_, i) => `word${i}`);
            const source = words.join(" ");
            const steps = words.map((word, i) => i === 0 ? word : lib.rgxGroup({}, [" ", word]));
            return () => lib.rgxWalker(source, steps).walk();
        },
    },
    {
        name: "rgx template with constants and groups",
        since: "15.0.0",
        iterations: 200,
        run(lib) {
            const rgx = lib.default;
            const digit = lib.rgxConstant("digit");
            return () => rgx()`
                ${lib.rgxGroup({ name: "year" }, lib.rgxRepeat(digit, 4, 4))}-
                ${lib.rgxGroup({ name: "month" }, lib.rgxRepeat(digit, 2, 2))}-
                ${lib.rgxGroup({ name: "day" }, lib.rgxRepeat(digit, 2, 2))}
                ${lib.rgxRepeat([lib.rgxConstant("whitespace"), "T"], 0, 1)}
            `;
        },
    },
    {
        name: "rgxParse of a medium regex",
        since: "15.0.0",
        iterations: 200,
        run(lib) {
            const source = /^(?<user>[\w.+-]+)@(?<host>(?:[a-z\d-]+\.)+[a-z]{2,})(?::(\d{1,5}))?(?=\s|$)|\b(?:foo|bar|baz)+\b/i;
            return () => lib.rgxParse(source);
        },
    },
    {
        // Rewritten in 15.0.0 to parse the pattern.
        name: "accent-insensitive flag transform",
        since: "15.0.0",
        iterations: 200,
        run(lib) {
            return () => new lib.ExtRegExp("(?<word>caf[ée]|na[iï]ve|resume)\\s+\\w+", "ai");
        },
    },
    {
        name: "list parse of 100 items",
        since: "15.2.0",
        iterations: 20,
        run(lib) {
            const text = Array.from({ length: 100 }, (_, i) => `item${i}`).join(", ");
            return () => lib.rgxList(/\w+/, ",", { padSeparator: true, min: 1, max: null }).parse(text);
        },
    },
    {
        name: "atomic group and possessive repeat, resolve and match",
        since: "15.2.0",
        iterations: 200,
        run(lib) {
            const text = "a".repeat(30) + "b";
            return () => {
                const regex = lib.rgxa([
                    lib.rgxAtomic([lib.rgxRepeat(["a", "b"], 1, null, { possessive: true })]),
                    lib.rgxRepeat(lib.rgxConstant("digit"), 0, null, { possessive: true }),
                ]);
                return regex.exec(text);
            };
        },
    },
    {
        name: "exact text under the i and a flags",
        since: "15.2.0",
        iterations: 200,
        run(lib) {
            return () => lib.rgxa(["Café ", lib.rgxExact("Résumé"), /\s+\w+/], "ia");
        },
    },
    {
        // Not released yet: next minor after 15.2.0. Change `since` if the release gets another version.
        name: "permutation parse of 6 items",
        since: "15.3.0",
        iterations: 50,
        run(lib) {
            const items = ["red", "green", "blue", "cyan", "magenta", "yellow"];
            const text = ["yellow", "blue", "red", "magenta", "cyan", "green"].join(" ");
            return () => lib.rgxPermutation(items, { separator: " " }).parse(text);
        },
    },
];
