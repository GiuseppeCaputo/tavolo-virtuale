# editor.bundle.js

Pacchetto unico dell'editor del diario, fatto con esbuild (niente CDN: si carica dal nostro hosting e solo quando si apre il Diario).

Contiene: Quill 2.0.3 (BSD-3-Clause), Yjs 13.6.20 (MIT), y-quill 1.0.0 (MIT) e le loro dipendenze
(parchment BSD-3-Clause, quill-delta MIT, lib0 MIT, eventemitter3 MIT, lodash-es MIT, fast-diff Apache-2.0).
Le licenze sono in fondo al file. Il foglio di stile è public/css/quill.snow.css (da Quill).

Per rifarlo:

    npm i quill@2.0.3 yjs@13.6.20 y-quill@1.0.0 esbuild
    # entry.js:
    #   export { default as Quill } from 'quill';
    #   export * as Y from 'yjs';
    #   export { QuillBinding } from 'y-quill';
    npx esbuild entry.js --bundle --format=esm --minify --legal-comments=eof --outfile=editor.bundle.js
