# Security Policy

## Reporting a Vulnerability

If you discover a security issue in `hemocharts`, please report it privately via
[GitHub Security Advisories](https://github.com/fcaravaca/hemocharts/security/advisories/new)
or by opening a minimal reproduction report without sensitive data.

Please include:

- A description of the issue and potential impact
- Steps or a minimal Blood snippet to reproduce it
- The commit SHA and Blood toolchain version used

## Architecture & Trust Boundaries

- **`packages/core` (`hemocharts`)**, **`packages/export` (`hemocharts.export`)**, and
  **`packages/fx` (`hemocharts.fx`)** are pure Blood packages with **zero external
  dependencies**, no FFI, no network access, and no filesystem I/O.
- **`packages/ui` (`hemocharts.ui`)**, **`packages/web` (`hemocharts.web`)**, and
  **`examples/playground`** depend on Blood's official `ui` / `ui.web` stdlib
  packages (`allow_ffi: true`, `allow_callbacks: ["blood_ui_live_relayout_cb"]`)
  to render frames onto Canvas 2D and expose WebAssembly exports for the static
  documentation demos.
- **`surface.wasm`** is not committed to the repository; it is compiled from
  source in CI (`.github/workflows/pages.yml`) via `examples/site/build_docs.sh`
  when deploying the interactive documentation to GitHub Pages.
