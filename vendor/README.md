# Local browser assets

These are the browser distributions used in the Sense preview. No CDN or runtime download is required.

- KaTeX 0.19.1: `dist/katex.min.{js,css}` and `dist/fonts/*.woff2` (MIT).
- Mermaid 13.0.0: `dist/mermaid.min.js` (MIT); served only for the sandboxed renderer.
- marked-footnote: `dist/index.umd.js` (MIT).
- PowerShell syntax definition for highlight.js (BSD-3-Clause), registered after the common languages.

The pinned Pi package already ships Marked, marked-cjk-friendly and highlight.js in its HTML exporter. Sense uses those builds directly. The HTTP allowlist and asset tests must be checked when changing Pi versions.
