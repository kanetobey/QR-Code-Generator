// Crash log: tells the log when this page breaks. The page is at
// https://murder-cycle.netlify.app/crashes, and the README there explains it.
//
// Its script tag goes first in <head>, so it hears about everything that loads
// after it, and names the project: data-project="murder-cycle". The original of
// this file is in the Murder-Cycle repo. The other projects carry the same one,
// so change it there first.
//
// Three rules:
//   1. It can't break or slow the page. It only listens. Until something
//      crashes it sends nothing, stores nothing and draws nothing.
//   2. It sends the error, the file and line, the page's path and a random
//      browser id made at the first crash. No names, nothing typed, no
//      cookies. Nothing at all with Do Not Track or Global Privacy Control on.
//   3. It is quiet: each crash once per page load, five at most.
(function () {
  try {
    var LOG = 'https://murder-cycle.netlify.app/crash';
    var tag = document.currentScript, project = tag.getAttribute('data-project');
    var ignore = tag.getAttribute('data-ignore');       // a script that ad blockers stop
    var seen = {}, sent = 0;

    // The live sites only: not a file, a test server or a Netlify preview.
    if (location.protocol !== 'https:' || /--|^localhost$|^[\d.]+$/.test(location.hostname)) return;
    if (navigator.webdriver || navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true) return;

    // Some errors quote the data they choked on, and data can be personal.
    var clean = function (text) {
      return String(text)
        .replace(/^Uncaught (\(in promise\) )?/, '')     // Chrome adds it, Safari doesn't
        .replace(/"[^]*" is not valid JSON/, '(data) is not valid JSON')
        .replace(/\b(data|blob):[^\s'")]+/g, '$1:...')
        .replace(/(https?:\/\/[^\s?#'")]+)[?#][^\s'")]*/g, '$1')
        .replace(/[^\s@'"(]+@[^\s@'")]+/g, '(email)')
        .slice(0, 200);
    };
    var browserId = function () {
      var id = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
      try {
        var kept = localStorage.getItem('crash_id');
        if (kept) return kept;
        localStorage.setItem('crash_id', id);
      } catch (e) { /* storage is off: this page load counts as one browser */ }
      return id;
    };

    var report = function (message, file, line, col) {
      if (sent >= 5) return;
      var key = message + '|' + file + '|' + line;
      if (seen[key]) return;
      seen[key] = true;
      file = String(file || '').split(/[?#]/)[0];
      // Browser extensions run inside the page too. Their crashes aren't ours.
      if (/^(\w+-)*extension:|^webkit-masked-url:/.test(file)) return;
      if (/ResizeObserver loop/.test(message)) return;   // a warning, not a crash
      sent++;
      fetch(LOG, {
        method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true,
        body: JSON.stringify({
          project: project, message: clean(message), file: file.replace(location.origin, ''),
          line: line || 0, col: col || 0, page: location.pathname,
          touch: navigator.maxTouchPoints > 1, id: browserId()
        })
      }).catch(function () {});
    };

    // `true`: a script that fails to load tells only its own tag, on the way down.
    addEventListener('error', function (e) {
      try {
        var el = e.target;
        if (el && el.tagName) {
          if (el.tagName !== 'SCRIPT' || navigator.onLine === false) return;
          if (ignore && el.src.indexOf(ignore) > -1) return;
          return report('A script did not load', el.src || location.href, 0, 0);
        }
        // Another company's script: the browser hides what happened and where.
        if (!e.filename && !e.error) return;
        report(e.message, e.filename, e.lineno, e.colno);
      } catch (err) { /* the log must never be the thing that breaks */ }
    }, true);

    addEventListener('unhandledrejection', function (e) {
      try {
        var why = e.reason, stack = String((why && why.stack) || '');
        // A sound that wasn't allowed to play, a request that was called off.
        if (why && /^(AbortError|NotAllowedError)$/.test(why.name)) return;
        if (navigator.onLine === false) return;
        var at = stack.match(/([\w-]+:\/\/[^\s)]+?):(\d+):(\d+)/) || [];
        report((why && why.message) ? (why.name || 'Error') + ': ' + why.message : 'Promise failed: ' + why, at[1], +at[2], +at[3]);
      } catch (err) { /* as above */ }
    });
  } catch (err) { /* as above */ }
})();
