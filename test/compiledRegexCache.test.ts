import { cachedRegexWithFlag, cachedStepRegex, rgxCompileRegistryVersion } from "src/internal/compiledRegexCache";
import {
    ExtRegExp, regexWithFlags, rgxLexer, rgxWalker, RGXPatternTransformer, registerFlagTransformer, unregisterFlagTransformer,
    registerRGXPatternTransformer, unregisterRGXPatternTransformer, setRGXPatternTransformerEnabled,
} from "src/index";

const upperX: RGXPatternTransformer = source => source.replaceAll("x", "X");

afterEach(() => {
    unregisterRGXPatternTransformer("upper-x");
    unregisterFlagTransformer("z");
});

describe("compile registry version", () => {
    it("changes whenever a flag or pattern transformer registry changes", () => {
        const changes: (() => void)[] = [
            () => registerRGXPatternTransformer("upper-x", upperX),
            () => setRGXPatternTransformerEnabled("upper-x", false),
            () => unregisterRGXPatternTransformer("upper-x"),
            () => registerFlagTransformer("z", exp => [exp.source, exp.flags]),
            () => unregisterFlagTransformer("z"),
        ];

        for (const change of changes) {
            const before = rgxCompileRegistryVersion();
            change();
            expect(rgxCompileRegistryVersion()).toBe(before + 1);
        }
    });

    it("doesn't change when unregistering a pattern transformer that isn't registered", () => {
        const before = rgxCompileRegistryVersion();
        unregisterRGXPatternTransformer("missing");
        expect(rgxCompileRegistryVersion()).toBe(before);
    });
});

describe("cachedRegexWithFlag", () => {
    it("reuses the regex built for the same regex object and flag", () => {
        const regex = new ExtRegExp("a+", "i");
        const sticky = cachedRegexWithFlag(regex, "y");
        expect(cachedRegexWithFlag(regex, "y")).toBe(sticky);
        expect(sticky.source).toBe(regexWithFlags(regex, "y").source);
        expect(sticky.flags).toBe("iy");

        const global = cachedRegexWithFlag(regex, "g");
        expect(global).not.toBe(sticky);
        expect(global.flags).toBe("gi");

        // Another regex object with the same pattern gets its own.
        expect(cachedRegexWithFlag(new ExtRegExp("a+", "i"), "y")).not.toBe(sticky);
        // Plain RegExps are cached too.
        const plain = /b/;
        expect(cachedRegexWithFlag(plain, "y")).toBe(cachedRegexWithFlag(plain, "y"));
    });

    it("rebuilds after a registry change", () => {
        const regex = /x/;
        const before = cachedRegexWithFlag(regex, "y");
        registerRGXPatternTransformer("upper-x", upperX);
        const after = cachedRegexWithFlag(regex, "y");
        expect(after).not.toBe(before);
        expect(after.source).toBe("X");
    });

    it("doesn't cache instances of other RegExp subclasses", () => {
        class MyRegExp extends RegExp {}
        const regex = new MyRegExp("a");
        expect(cachedRegexWithFlag(regex, "y")).not.toBe(cachedRegexWithFlag(regex, "y"));
    });
});

describe("cachedStepRegex", () => {
    it("reuses the regex compiled for the same source", () => {
        const regex = cachedStepRegex("step-a");
        expect(regex).toBeInstanceOf(ExtRegExp);
        expect(regex.flags).toBe("");
        expect(cachedStepRegex("step-a")).toBe(regex);
        expect(cachedStepRegex("step-b")).not.toBe(regex);
    });

    it("rebuilds after a registry change", () => {
        const before = cachedStepRegex("x");
        registerRGXPatternTransformer("upper-x", upperX);
        const after = cachedStepRegex("x");
        expect(after).not.toBe(before);
        expect(after.source).toBe("X");
    });

    it("starts over once it holds too many sources", () => {
        const first = cachedStepRegex("first");
        for (let i = 0; i < 500; i++) cachedStepRegex(`filler${i}`);
        expect(cachedStepRegex("first")).not.toBe(first);
    });
});

describe("cached regexes in the walker and lexer", () => {
    it("pick up pattern transformers registered between matches", () => {
        const lexer = rgxLexer("xX", { default: [{ id: "x", type: "resolve", token: "x" }] });
        expect(lexer.consume()?.raw).toBe("x");
        registerRGXPatternTransformer("upper-x", upperX);
        expect(lexer.consume()?.raw).toBe("X");

        unregisterRGXPatternTransformer("upper-x");
        const walker = rgxWalker("xX", ["x"], { looping: true });
        walker.step();
        registerRGXPatternTransformer("upper-x", upperX);
        walker.step();
        expect(walker.sourcePosition).toBe(2);
    });
});
