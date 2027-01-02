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

Recent codes are kept on the visitor's own device. Wi-Fi passwords are left out of them, so a restored
Wi-Fi code asks for its password before it shows or exports again.

## Tests

`tests/` opens the app at iPhone size in Safari's engine and in Chromium on every pull request
(`.github/workflows/checks.yml`). It runs on GitHub's machines and reaches no live site. The page
doesn't load anything from that folder.

## Change log

- **2027-01-01**: Fixes to the 2.0 app. `v1/` is unchanged.
  - Recent codes no longer keep Wi-Fi passwords. Any saved before today are removed from the device
    the next time the page opens there.
  - Copy hands Safari the picture from inside the tap, which Safari asks for.
  - Added Share, where the browser can share a picture. On an iPhone its sheet has Save Image.
  - Phones and tablets: the preview comes first and is smaller on phones, and the empty preview no
    longer says "on the left". Buttons take a tap across at least 44px, text boxes no longer make an
    iPhone zoom in, and the page height follows Safari's bars.
  - Devices set to less motion get no moving cards, pop or confetti. Added the tests.
- **2026-12-30**: Added the crash log: `signals.js` and its tag in `index.html`. Added this README.
