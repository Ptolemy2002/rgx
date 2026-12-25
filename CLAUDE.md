This project is part of a git repository, and the folder this file is in is the root. Do not assume that the repository is in any path other than this one.

The project is a Regular Expression library with all source files in `./src` and all test files in `./test`. Before attempting to explore the codebase, run `ls` on these folders specifically to get a sense of the file structure and avoid needing to read more than necessary in your exploration. The codebase contains some TypeScript files that are standalone, and some folders containing multiple files and one `index.ts` file that exports the contents of the folder. For this reason, `index.ts` is generally unnecessary to read unless it is `./src/index.ts` specifically.

`./src/index.ts` exports all of the subfolders (except `internal`), so any public component can be imported directly from there.

The folder `./docs` should contain documentation for every public component (Table of contents in `./README.md`), so reading the relevant parts of that is a good way to give you an overview without needing to search specific sections. Reading just the "RGX" section of `./README.md` (top-level heading) gives you a very high-level overview of what the library is. Other files have details. Notably, you may be given a task in a state where there are currently unstaged changes or untracked files, in which case the docsmay not be up to date. If you find yourself needing to check for any additions, use `git status` and `git diff`. If you update any `Type Reference` section, search for other references to that type in the `docs` folder, as docs files redundantly list relevant types at the top of them for ease of reference, so you will need to update those as well.

If you find yourself needing to write a new docs file, read `./DOCS_GUIDE.md` for detailed instructions on file placement, structure, and formatting conventions.

While `./src/types.ts` contains most types, there are some types that are exported directly from their respective files.

The `test` directory contains tests for all public and internal components, aiming for 100% collective test coverage. They are organized similarly to `src`, but not exactly. Notably, individual test files may not cover all functionality, because the functionality is being provided by another component with its own tests in other files. So, don't get too ambitious and try to make tests that cover every possible case, since that will likely end up being redundant.

You can run `npm run test` to run all tests, and `npm run test:coverage` to run tests with a coverage report. In most cases, the printed coverage report in the terminal is sufficient, but if you want to see the detailed report, you can see `./coverage/index.html`.

When writing tests, aim for 100% coverage generally, but I am intentionally not covering the full depth parameter for any overrides of `RGXClassToken.clone()`, only when depth is `"max"` and when it is `0`, because testing it fully is extremely complicated to set up. A note about this is in the README.

`./PENDING_BREAKING_CHANGES.md` is a running list of breaking changes that are being deferred until a major release, along with the non-breaking workarounds currently in place for them. If you implement such a workaround, add an entry there. If you are making a major release, implement the pending changes and revert their workarounds as described there.

Changes to the exact text of error messages, the exact regex syntax the library generates (as long as it matches the same strings with the same captures), and the exact text of built-in `rgxExplain` explanations are not breaking changes, so don't add entries to `./PENDING_BREAKING_CHANGES.md` for them or list them under "Breaking" in the changelog. Still test them, to catch sanity and formatting problems, and update those tests when the text changes. The public rule is in the "What counts as breaking" section of `./MIGRATION.md`.

`./PENDING_MINOR_CHANGES.md` is a running list of planned features and improvements that can ship without breaking anything. When you implement one of its entries, delete the entry and add the change to the changelog. If a new idea comes up that isn't worth doing right away, add it there (or to `./PENDING_BREAKING_CHANGES.md` if it would be breaking), following the entry format at the top of the file.

`./MIGRATION.md` contains instructions for migrating between major versions of the library. If it is confirmed that a major release is necessary, update it accordingly.

Never make releases yourself, as the user has a specific workflow for this that requires 2FA. Also, never bump the package version number manually. If you need to view previous versions, each release has its own dedicated git commit with the version number as the text, so you can look through the git history to find them.

## Git workflow

The user is currently the sole contributor, so pull requests aren't needed. Commit on a branch, then merge it into `main` directly and push `main` once the user approves the change.

## Node version and test setup

The library generates regex modifier groups like `(?i:...)`, which need Node 23 or newer (declared in `engines` in `package.json` and in `.nvmrc`). On older versions (the Claude cloud environment has defaulted to Node 22), many test suites fail with errors like `Invalid regular expression: /(?m:$)/: Invalid group`. This is the environment, not a bug in the code. If `node --version` is below 23, run the tests with a newer Node, for example:

```bash
N=$(dirname $(npx -y node@24 -e 'console.log(process.execPath)'))
PATH=$N:$PATH npm run test
```

## CI and benchmarks

`.github/workflows/ci.yml` runs `typecheck`, `test:coverage` (which fails below 100% coverage) and `bench` on every push and pull request. `npm run bench` compares the speed of each case in `./bench/cases.js` with the published version named by its `since` (the oldest version with that feature, no older than 15.0.0, installed from npm into `./bench/.baselines`) and fails if one takes more than its allowed ratio. Cases newer than the version in `package.json` are timed without comparing. When you add a feature worth guarding, add a case with `since` set to the version it will ship in, using only APIs that exist in that version. See `./bench/README.md`. If a change makes a case fail, find out why before raising its `maxRatio`, and track any accepted slowdown in `./PENDING_MINOR_CHANGES.md`.

## Changelog

`./CHANGELOG.md` lists the changes in each released version from 10.0.0 onward. When you make a user-facing change, add it to the "Unreleased" section, under "Breaking", "Added", "Changed" or "Fixed". The user moves those entries under a version heading when they release.
