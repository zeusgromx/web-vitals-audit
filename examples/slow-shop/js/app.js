// Sticky header effect, recalculated on every scroll event.
window.addEventListener('scroll', () => {
  document.querySelectorAll('.card').forEach((c) => c.getBoundingClientRect());
});
// A promo bar injected above the content after load: shifts the whole page down.
setTimeout(() => {
  document.getElementById('promo-slot').innerHTML = '<div class="promo">Winter sale: 20% off all prints</div>';
}, 1200);
