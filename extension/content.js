// extension/content.js
(async () => {
  const { detectSignup } = await import(chrome.runtime.getURL("lib/signup.js"));
  let fired = false;

  function check() {
    if (fired) return;
    if (detectSignup(document)) {
      fired = true;
      chrome.runtime.sendMessage({ type: "signup-detected" });
      observer.disconnect();
    }
  }

  // Debounced re-check as SPA auth forms mount after load.
  let t = null;
  const observer = new MutationObserver(() => {
    clearTimeout(t);
    t = setTimeout(check, 500);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  check();
  // Stop watching after 20s regardless, to avoid a permanent observer.
  setTimeout(() => observer.disconnect(), 20000);
})();
