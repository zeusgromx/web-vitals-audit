// Simulates a heavy third-party tag: 400 ms of synchronous work before the page can render.
const start = performance.now();
while (performance.now() - start < 400) {}
window.analyticsReady = true;
