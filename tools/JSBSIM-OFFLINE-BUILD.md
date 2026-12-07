# Offline rebuild of the JSBSim engine for Windows

This recipe rebuilds the paired modules used by the desktop ballast-and-altitude experiment. The app uses the SDK, engine module and WASM from its own origin. The engine was linked with `-sDYNAMIC_EXECUTION=0` and the desktop content security policy still denies string code generation.

## Inputs

Use the wrapper and JSBSim archives named in `jsbsim-offline-lock.json`, and the pinned Windows Emscripten 3.1.69 SDK ZIP. The lock lists the SHA-256 of each archive, the unmodified wrapper CMake file, the updated CMake file, the checked-in generated bindings, the upstream compatibility patch and both outputs. Each exact source revision and download URL is in the lock. The source inventory records the wrapper's vendor gitlink.

Use an already extracted copy of that SDK and its cache in a writable scratch directory. Python 3.13, Git, CMake 4.3.2, Ninja and Node 26 were present on the validation host. No package manager or upstream release script is used by the offline build. Use a new output directory and keep the SDK's binaries separate from the app.

```powershell
python tools/rebuild-jsbsim-offline.py --sources <source-archive-directory> --sdk-archive <wasm-binaries.zip> --sdk-install <extracted-install-directory> --output <new-build-directory>
```

The recipe checks the SDK ZIP and its relevant extracted compiler files against each other, extracts the two pinned source trees, applies the pinned compatibility patch and adds the single linker option. It sets `SOURCE_DATE_EPOCH` to reproduce the date and time embedded by the first build. The offline rebuild on IZA reproduced both artifacts byte for byte. See `Rebuild-Receipt.json` in its output directory.

Use the modules as a pair. The packaged names `assets/vendor/jsbsim/engine.mjs` and `assets/vendor/jsbsim/engine.wasm` correspond to the identically hashed outputs `build/jsbsim_wasm.mjs` and `build/jsbsim_wasm.wasm`. The pinned SDK is recorded in the [component notice](../assets/vendor/jsbsim/NOTICE.md).

The desktop app takes this pair from its packaged assets. A supported end-user override is still open. This recipe covers the technical reproduction of the JSBSim pair. The release review still needs to cover delivery of corresponding source and replacements for all dependencies.
