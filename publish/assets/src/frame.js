// publish/assets/src/frame.js
/**
 * Fit the popup frame to the popup.
 *
 * The popup renders itself asynchronously — real popup.js, a fetch and a dynamic
 * import — so its height is not known when this runs. Poll until it settles, and
 * let the render script's own delay hold the screenshot until then.
 *
 * Measure the body box rather than documentElement.scrollHeight: scrollHeight is
 * never smaller than the iframe's own viewport, so once a taller first paint has
 * grown the frame, a shorter final view leaves dead white space under it. Chrome
 * sizes a real popup to its content, and the artwork has to do the same. body has
 * no height of its own and its padding blocks margin collapse, so its border box
 * is exactly the popup's height.
 */
const iframe = document.querySelector(".device iframe");
if (iframe) {
  let last = 0;
  setInterval(() => {
    const body = iframe.contentDocument?.body;
    const h = body ? Math.ceil(body.getBoundingClientRect().height) : 0;
    if (h && h !== last) {
      last = h;
      iframe.style.height = `${h}px`;
    }
  }, 80);
}
