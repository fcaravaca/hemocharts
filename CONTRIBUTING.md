# Contributing to Hemocharts

Thanks for your interest in contributing to `hemocharts`! Bug reports, regression
tests, documentation improvements, and focused pull requests are all welcome.

## Development setup

- **Blood toolchain:** `0.0.26` (pinned in `workspace.blood`).
- **Native builds:** `clang` 16+ / `lld` / `gcc`.
- **Wasm builds (optional, for playground/docs):** `clang` 19+ and `wasm-ld` 19 (`BLOOD_WASM_LD`).
- **Python 3.9+:** for public API doc checks (`examples/site/api.py --check`) and the numerical oracle (`examples/qa/verify_oracle.py`).

## Verification before opening a PR

Run these from the repository root:

```sh
blood check
blood test
python3 examples/site/api.py --check
```

If your change touches scales, statistics, or layout math, also run the Python
numerical oracle (requires `numpy` and `scipy`):

```sh
blood run qa.main && python3 examples/qa/verify_oracle.py
```

## Guidelines

- **Keep `packages/core` and `packages/export` pure Blood:** zero external dependencies, no FFI, no network, and no filesystem I/O.
- **Document every public declaration:** add `///` comments in English on public functions, structs, struct fields, enums, and enum variants, placed *before* any `@derive` attributes. CI enforces this via `python3 examples/site/api.py --check`.
- **Do not edit `docs/` by hand:** edit package sources or `examples/site/`; GitHub Pages rebuilds `docs/` from source on release.
- **Add regression tests:** bug fixes should include a focused test that fails before the fix and passes after it.
- **Keep PRs focused:** one bug fix or feature per pull request makes review fast and easy. Add a short note under `## [Unreleased]` in `CHANGELOG.md` for user-facing changes.

## Reporting security issues

Please do not open public issues for security vulnerabilities. See [SECURITY.md](SECURITY.md).
