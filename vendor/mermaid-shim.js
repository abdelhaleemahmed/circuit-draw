// mermaid-shim.mjs — ESM wrapper around the IIFE mermaid.min.js bundle.
//
// Background: sphinxcontrib-mermaid 2.x emits
//
//     <script type="module">import mermaid from "<URL>";
//     mermaid.initialize(...);  mermaid.run(); ...
//
// which expects <URL> to be an ES module with a default export. The
// vendored mermaid.min.js in this directory is the IIFE / esbuild-bundled
// build (sets `globalThis.mermaid`), not an ESM build, and the official
// ESM build (mermaid.esm.min.mjs) is not on disk.
//
// This shim bridges the gap: it loads the IIFE bundle by injecting a
// classic `<script>` tag, waits for it, then re-exports the global as
// the ESM default. The extension's emitted import resolves against this
// shim and gets a working `mermaid` object back.

const url = new URL('./mermaid.min.js', import.meta.url).href;

await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = url;
    s.onload  = () => resolve();
    s.onerror = () => reject(new Error('Failed to load ' + url));
    document.head.appendChild(s);
});

export default globalThis.mermaid;
