# QR Code Generator

Makes QR codes for links, Wi-Fi, contacts and more. Live at https://qr-code-makr.netlify.app and
https://kanetobey.github.io/QR-Code-Generator/. Both update when `main` changes.

`index.html`, `v2.css` and `v2.js` are the app. `v1/` is the original, kept unchanged.

## Crash log

If the page breaks in someone's browser, `signals.js` tells the shared crash log at
[murder-cycle.netlify.app/crashes](https://murder-cycle.netlify.app/crashes). It sends the error,
file, line, browser and a random id made at the first crash. It sends nothing until something
breaks, and nothing at all with Do Not Track on. The original of the file is in the
Murder-Cycle repo: change it there, then copy it here.

The original in `v1/` doesn't report crashes, because it is kept unchanged. What someone puts in a
QR code is never sent.

## Change log

- **2026-12-30**: Added the crash log: `signals.js` and its tag in `index.html`. Added this README.
