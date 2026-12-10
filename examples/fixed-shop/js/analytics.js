// Same 400 ms of work, split into small chunks that yield to the browser between them.
const chunks = 40;
let done = 0;
function work() {
  const start = performance.now();
  while (performance.now() - start < 10) {}
  if (++done < chunks) setTimeout(work, 0);
  else window.analyticsReady = true;
}
setTimeout(work, 0);
