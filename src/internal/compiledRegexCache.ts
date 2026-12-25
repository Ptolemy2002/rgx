import { ExtRegExp } from "src/ExtRegExp";
import { createRegex } from "src/utils/createRegex";
import { regexWithFlags } from "src/utils/regexWithFlags";

// Compiling a pattern depends on the flag and pattern transformer registries as well as its source and flags, so the
// caches below are only used while those registries stay the same. Each change to them bumps this version.
let compileRegistryVersion = 0;

export function bumpRGXCompileRegistryVersion(): void {
    compileRegistryVersion++;
}

export function rgxCompileRegistryVersion(): number {
    return compileRegistryVersion;
}

type DerivedRegexes = { version: number, y?: ExtRegExp, g?: ExtRegExp };
const derivedRegexes = new WeakMap<RegExp, DerivedRegexes>();

// Returns the same regex as regexWithFlags(regex, flag), reusing the one built for the same regex object before. The
// match utilities set lastIndex before every exec, so sharing the result between calls is safe. Only plain RegExps and
// ExtRegExps are cached, since a subclass could report different flags or sources over time.
export function cachedRegexWithFlag(regex: RegExp, flag: "y" | "g"): ExtRegExp {
    const prototype = Object.getPrototypeOf(regex);
    if (prototype !== RegExp.prototype && prototype !== ExtRegExp.prototype) return regexWithFlags(regex, flag);

    let entry = derivedRegexes.get(regex);
    if (entry === undefined || entry.version !== compileRegistryVersion) {
        entry = { version: compileRegistryVersion };
        derivedRegexes.set(regex, entry);
    }

    return entry[flag] ??= regexWithFlags(regex, flag);
}

// Walker steps resolve to the same few sources over and over, especially when looping, so their compiled regexes are
// kept by source. The cache is cleared when it grows past this size, so steps built from ever-changing dynamic parts
// can't make it grow without bound.
const MAX_STEP_REGEXES = 500;
const stepRegexes = new Map<string, ExtRegExp>();
let stepRegexesVersion = compileRegistryVersion;

// Returns the same regex as createRegex(source, "", true), reusing the one built for the same source before.
export function cachedStepRegex(source: string): ExtRegExp {
    if (stepRegexesVersion !== compileRegistryVersion || stepRegexes.size >= MAX_STEP_REGEXES) {
        stepRegexes.clear();
        stepRegexesVersion = compileRegistryVersion;
    }

    let regex = stepRegexes.get(source);
    if (regex === undefined) {
        regex = createRegex(source, "", true);
        stepRegexes.set(source, regex);
    }

    return regex;
}
