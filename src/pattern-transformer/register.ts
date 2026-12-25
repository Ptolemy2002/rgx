import { RGXInvalidPatternTransformerKeyError, RGXInvalidRegexStringError, RGXPatternTransformerConflictError } from "src/errors";
import { ExtRegExp } from "src/ExtRegExp";
import { modifierGroupAlternativesPatternTransformer, modifierGroupLeaksPatternTransformer } from "./modifierGroup";
import { finishRGXAtomicGroups } from "src/internal/finishAtomicGroups";
import { scanOptionsFromFlags } from "src/internal/scanRegexSource";
import { bumpRGXCompileRegistryVersion } from "src/internal/compiledRegexCache";

// A rewrite applied to every finished pattern the library compiles, usually to work around a regex engine bug. It
// receives the pattern's source and vanilla flags, and returns a source that matches the same strings with the same
// captures. Transformers should leave sources they don't need to change untouched, and must give the same result when
// applied to their own output, since a finished pattern can be placed into another one and finished again.
export type RGXPatternTransformer = (source: string, flags: string) => string;

// Applied in the order they were registered. Enabled transformers are the ones finished patterns go through when
// nothing says which ones to apply.
const patternTransformers = new Map<string, { transformer: RGXPatternTransformer, enabled: boolean }>();

function assertHasRGXPatternTransformer(id: string) {
    if (!patternTransformers.has(id)) throw new RGXInvalidPatternTransformerKeyError("No pattern transformer exists under this id.", id);
}

export function hasRGXPatternTransformer(id: string): boolean {
    return patternTransformers.has(id);
}

export function listRGXPatternTransformers(enabledOnly: boolean = false): string[] {
    return [...patternTransformers].filter(([, { enabled }]) => !enabledOnly || enabled).map(([id]) => id);
}

export function registerRGXPatternTransformer(id: string, transformer: RGXPatternTransformer, enabled: boolean = true): void {
    if (patternTransformers.has(id)) throw new RGXPatternTransformerConflictError("Pattern transformer already exists under this id.", id);
    patternTransformers.set(id, { transformer, enabled });
    bumpRGXCompileRegistryVersion();
}

export function isRGXPatternTransformerEnabled(id: string): boolean {
    assertHasRGXPatternTransformer(id);
    return patternTransformers.get(id)!.enabled;
}

export function setRGXPatternTransformerEnabled(id: string, enabled: boolean): void {
    assertHasRGXPatternTransformer(id);
    patternTransformers.get(id)!.enabled = enabled;
    bumpRGXCompileRegistryVersion();
}

export function unregisterRGXPatternTransformer(id: string): boolean {
    const deleted = patternTransformers.delete(id);
    if (deleted) bumpRGXCompileRegistryVersion();
    return deleted;
}

export function registerBuiltInRGXPatternTransformers() {
    registerRGXPatternTransformer("modifier-group-alternatives", modifierGroupAlternativesPatternTransformer);
    registerRGXPatternTransformer("modifier-group-leaks", modifierGroupLeaksPatternTransformer);
}

export function unregisterBuiltInRGXPatternTransformers() {
    unregisterRGXPatternTransformer("modifier-group-alternatives");
    unregisterRGXPatternTransformer("modifier-group-leaks");
}

export function applyRGXPatternTransformersToSource(source: string, flags: string = '', ids: readonly string[] | null = null): string {
    for (const id of ids ?? []) assertHasRGXPatternTransformer(id);
    // Transformers are given a finished pattern, so its atomic groups are finished too.
    source = finishRGXAtomicGroups(source, scanOptionsFromFlags(flags)).source;

    // The registration order is kept even when ids are given in a different order.
    for (const [id, { transformer }] of patternTransformers) {
        if (ids !== null && !ids.includes(id)) continue;

        const transformed = transformer(source, flags);
        if (transformed === source) continue;

        try {
            new RegExp(transformed, flags);
        } catch (e: unknown) {
            if (e instanceof SyntaxError) {
                throw new RGXInvalidRegexStringError(`Pattern transformer "${id}" produced an invalid regex.`, transformed, e);
            }

            // This is ignored because I don't know what kind of
            // unexpected errors might happen.
            /* istanbul ignore next */
            throw e;
        }

        source = transformed;
    }

    return source;
}

export function applyRGXPatternTransformers<T extends RegExp>(regex: T, ids?: readonly string[] | null): T extends ExtRegExp ? ExtRegExp : RegExp;
export function applyRGXPatternTransformers(regex: RegExp, ids: readonly string[] | null = null): RegExp {
    // An ExtRegExp is rebuilt with the given transformers added to the ones it already had, so it keeps its custom
    // flags, its original source, and its exact text. Ones that have been unregistered since are left out.
    if (regex instanceof ExtRegExp) {
        const added = ids ?? listRGXPatternTransformers();
        const kept = regex.patternTransformers.filter(id => patternTransformers.has(id));
        return new ExtRegExp(regex.originalSource, regex.flags, [...new Set([...kept, ...added])], regex.exactMarkers);
    }

    // Other subclasses can report flags in `flags`, which a plain RegExp can't take. The RegExp
    // getter reports only the vanilla flags.
    const flags = Reflect.get(RegExp.prototype, "flags", regex) as string;
    return new RegExp(applyRGXPatternTransformersToSource(regex.source, flags, ids), flags);
}
