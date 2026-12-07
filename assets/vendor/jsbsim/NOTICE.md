# JSBSim in the VZLET LAB ballast experiment

The SDK is @0x62/jsbsim-wasm 1.2.4-beta.4, copyright 2026 Benedict Lewis, licensed under MIT. See LICENSE-MIT.txt.

The engine is built from the wrapper commit 6c09d246ac31a6aa6643608c611a5cdb24231d44 and the pinned JSBSim source commit 1a2e114d79af2430db02a4f7a4a85328cdc5d403 (1.2.5.dev1 in that source). JSBSim is licensed under LGPL-2.1-or-later. See COPYING-LGPL-2.1.txt and the pinned source notices.

The engine loader and binary form a single build. Emscripten 3.1.69 links the wrapper's existing bindings with the upstream compatibility patch and the additional option \`-sDYNAMIC_EXECUTION=0\`.

| Packaged file | SHA-256 |
| --- | --- |
| sdk.mjs | d54a8be7dcdaec9f4f70aed2580797d67e6e18aff60b1bf5bbfd2df915ac5bc7 |
| engine.mjs | 8483fb4521f02b5f702f328db1e06bd7a1fc88033a82cf0b3a6bc9d3c0ca09ee |
| engine.wasm | 02d34e5ce3592fa503341c5db50dec6ed3f95144ae2875f47fc966f69024d399 |

[SDK, generated bindings, build scripts and compatibility patch](https://github.com/0x62/jsbsim-wasm/tree/6c09d246ac31a6aa6643608c611a5cdb24231d44)

[Engine source and license](https://github.com/JSBSim-Team/jsbsim/tree/1a2e114d79af2430db02a4f7a4a85328cdc5d403)

The project generates the aircraft XML in memory. The app package contains no upstream JSBSim aircraft XML or aircraft assets.

This is a private integration candidate. Public distribution remains subject to a separate review of the corresponding-source and replacement delivery.
