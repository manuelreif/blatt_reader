// PDF.js's worker with the missing JavaScript added first (polyfills.mjs). src/reader/foliate.ts points
// PDF.js here instead of straight to its own worker file, foliate-js itself stays untouched.
import './polyfills.mjs'

// PDF.js runs the worker's code in the page if the browser starts no worker; it then needs this export
export { WorkerMessageHandler } from '../foliate-js/vendor/pdfjs/pdf.worker.mjs'
