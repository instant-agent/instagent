# Dependency licenses

This source archive includes lockfiles and install instructions. npm packages, Python wheels, browser downloads and model weights are installed separately.

The four npm lockfiles declare MIT, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD, Apache-2.0, CC0-1.0 and expressions containing LGPL-3.0-or-later. The LGPL expressions apply to optional Sharp/libvips platform binaries. Any future distribution that bundles those binaries needs a separate review of LGPL and bundled component obligations.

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

These transitive versions describe the reviewed Python environment. The requirements file pins the four direct dependencies. Later installations can resolve different transitive versions or platform wheels.

## Icons and illustrations

The Join icon directory and the personal site's `icons/sites` directory include CC0 notices. Commit `df344891` replaced unverified artwork with neutral drawings. A later change, `cb752b4e`, restored 19 assets in the personal site's `icons/` directory. Those comprise five versions of the project mark and fourteen service logos. The adjacent CC0 notices do not establish a license for the restored files.

The repository records the restoration but contains no file-specific redistribution grant for the fourteen service logos. The project mark is covered by the branding terms in CONTRIBUTING.md. The original inline illustrations in the personal home and settings pages also have an outstanding rights review. Keep these items on the publication checklist until the maintainers can document permission or replace the artwork. See [icon history and scope](relink-onepager/neurips-site/site/icons/README.md).

The two bundled browser scripts retain their [MIT notices](relink-onepager/neurips-site/site/vendor/LICENSES.md). The project itself is licensed under the MIT License; see LICENSE.
