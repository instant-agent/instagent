# Standalone distribution dependency licenses

The root [MIT license](LICENSE) covers first-party Standalone code. Third-party components retain their own licenses and notices. This inventory distinguishes material in the source tree from software and models installed separately; it is not a license grant for third-party assets.

## npm dependencies

Counts come from the `packages` entries in each retained lockfile, excluding the project entry (`""`). They include dev and optional entries and are not counts of unique packages or of what is installed on any one platform.

| Lockfile | Dependency entries |
| --- | ---: |
| [Root](package-lock.json) | 1 |
| [Join Desk](andbot-join/desk/package-lock.json) | 25 |
| [Join](andbot-join/package-lock.json) | 83 |
| [Bio Worker](bio/worker/package-lock.json) | 94 |
| [Card Render](card-render/package-lock.json) | 80 |
| [MCP Server](mcp-server/package-lock.json) | 94 |
| [Relay](relink-relay/package-lock.json) | 2 |
| [Router](router/package-lock.json) | 106 |
| **Total** | **485** |

The lockfiles declare `0BSD`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `CC0-1.0`, `ISC`, `MIT`, `Unlicense`, `MIT OR Apache-2.0`, `LGPL-3.0-or-later`, `Apache-2.0 AND LGPL-3.0-or-later`, and `Apache-2.0 AND LGPL-3.0-or-later AND MIT`. The LGPL expressions are on optional Sharp/libvips platform packages. Review the applicable licenses and notices separately if shipping those binaries. The [Vercel proxy](vercel-proxy/package.json) declares no npm dependencies and has no lockfile. `reader-local` is not part of this source tree.

## Python converter

The [converter requirements](scripts/standalone/converter-requirements.txt) pin the first four distributions below. The remaining rows describe a previously reviewed environment, not a transitive lockfile. Installations can resolve different transitive versions and platform wheels.

| Python distribution | Reviewed version | Declared license |
| --- | --- | --- |
| pypdf | 6.21.4 | BSD-3-Clause |
| python-docx | 1.2.0 | MIT |
| python-pptx | 1.0.2 | MIT |
| openpyxl | 3.1.5 | MIT |
| lxml | 6.2.1 | BSD-3-Clause |
| Pillow | 11.3.0 | MIT-CMU |
| typing_extensions | 4.16.0 | PSF-2.0 |
| et_xmlfile | 2.0.0 | MIT |
| XlsxWriter | 3.3.5 | BSD-2-Clause |

## Vendor notices and static assets

- The NeurIPS site retains the historical [MIT notices for qrcode-generator and html-to-image](relink-onepager/neurips-site/site/vendor/LICENSES.md). The tracked `vendor` directory contains only that notice file; neither matching script was identified in the current site source.
- Existing notices cover the artwork identified as sourced from Simple Icons in the [Join icon documentation](andbot-join/site/join/icons/README.md) and [NeurIPS icon documentation](relink-onepager/neurips-site/site/icons/README.md), including its tool sprite. The original CC0 notices remain with the [Join artwork](andbot-join/site/join/icons/LICENSE.md) and [NeurIPS site icons](relink-onepager/neurips-site/site/icons/sites/LICENSE.md). The Join documentation distinguishes separately sourced site favicons from Simple Icons artwork.
- Provenance or redistribution terms were not verified for all retained favicons, channel and connector logos, or the [Feishu app setup icon](docs/feishu/app-icon.png). Do not infer MIT or CC0 for artwork from its presence in the tree. Fonts loaded from a CDN are separate from this source inventory.

## Installed or downloaded separately

- The [local setup instructions](scripts/standalone/README.md) use an external Chrome installation, MIT-licensed [llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/LICENSE), and the separately downloaded [Qwen3-Embedding-0.6B Q8_0 GGUF model at the documented revision](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/tree/370f27d7550e0def9b39c1f16d3fbaa13aa67728), declared Apache-2.0 by the publisher. Neither that model file nor a browser executable is tracked in the source tree.
- Card render verification can download Chromium separately. The [Join Desk image](andbot-join/desk/Dockerfile) installs Chromium and its support packages at build time; it and the [WeCom bridge image](wecom-kf-bridge/Dockerfile) use separately fetched base images. Chrome, Chromium, their bundled components, and operating-system packages retain their respective terms. The source inventory does not cover the complete contents of built images or downloaded binaries.
