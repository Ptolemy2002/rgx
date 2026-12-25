// Benchmark cases. Each case is a function of the library module, so the same
// code runs against the current build and the 15.0.0 baseline. Only use APIs
// that exist in both, with the same meaning.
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
        iterations: 200,
        run(lib) {
            const token = nest(6, (t) => lib.rgxRepeat(lib.rgxGroup({}, [t, "x"]), 1, 3), "a");
            return () => lib.rgxa([token]);
        },
    },
    {
        // Fixed in 15.0.0: nested wrappers resolved their token twice per check.
        name: "nested class wrappers resolution, 6 levels",
        iterations: 500,
        run(lib) {
            const token = nest(6, (t) => lib.rgxClassWrapper([t, "b"]), "a");
            return () => lib.rgxa([token]);
        },
    },
    {
        // Sped up in 15.0.0 by resolving "resolve" definitions once.
        name: "lexing ~600 lexemes",
        iterations: 5,
        // About 1.4x of 15.0.0 when this was added, so 1.5x would be flaky. See PENDING_MINOR_CHANGES.md.
        maxRatio: 1.75,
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
        iterations: 5,
        // About 2x of 15.0.0 when this was added, mostly from compiling each step as an ExtRegExp and running
        // pattern transformers since 15.2.0. See PENDING_MINOR_CHANGES.md.
        maxRatio: 2.5,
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
        name: "rgx template with constants and groups",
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
        iterations: 200,
        run(lib) {
            const source = /^(?<user>[\w.+-]+)@(?<host>(?:[a-z\d-]+\.)+[a-z]{2,})(?::(\d{1,5}))?(?=\s|$)|\b(?:foo|bar|baz)+\b/i;
            return () => lib.rgxParse(source);
        },
    },
    {
        // Rewritten in 15.0.0 to parse the pattern.
        name: "accent-insensitive flag transform",
        iterations: 200,
        run(lib) {
            return () => new lib.ExtRegExp("(?<word>caf[ée]|na[iï]ve|resume)\\s+\\w+", "ai");
        },
    },
];
