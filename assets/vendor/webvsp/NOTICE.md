# WebVSP / PR-DC

`webvsp_wasm.mjs` and `webvsp_wasm_bg.wasm` are the generated JavaScript and WebAssembly for the unmodified Rust geometry library from PR-DC / WebVSP, revision `74fe8f6c4abfcea61c2dfd9cf572313a2f674804`. Copyright (C) 2026 PR-DC. The library is licensed under LGPL-3.0-or-later. See the [license](LICENSE-LGPL-3.0.txt) and [corresponding source](https://github.com/PR-DC/WebVSP/tree/74fe8f6c4abfcea61c2dfd9cf572313a2f674804/rust).

Build from the `rust/` directory using Rust 1.91.1 and wasm-bindgen-cli 0.2.107.

```sh
rustup target add wasm32-unknown-unknown
cargo build --release --locked --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir output target/wasm32-unknown-unknown/release/webvsp_wasm.wasm
```

For the web package the two output files can be replaced in `assets/vendor/webvsp/`. Save the generated `webvsp_wasm.js` as `webvsp_wasm.mjs`. Run `node build.cjs` and `node platform/prepare.cjs` to regenerate the application and its service-worker manifest.

The release snapshot replaces three local source-file paths in the WebAssembly data section with same-length neutral labels. Code sections and the original LGPL notification are preserved. To avoid embedding local paths when rebuilding the library use Rust --remap-path-prefix.
