// Passive listener + one measurement per animation frame.
let pending = false;
window.addEventListener('scroll', () => {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { document.querySelector('header').classList.toggle('scrolled', scrollY > 10); pending = false; });
}, { passive: true });
setTimeout(() => {
  document.getElementById('promo-slot').innerHTML = '<div class="promo">Winter sale: 20% off all prints</div>';
}, 1200);
