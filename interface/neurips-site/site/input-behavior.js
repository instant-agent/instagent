// A drag across the page closes the keyboard: a touch that starts outside the focused field and moves past 10px blurs it.
// A drag inside the field (a textarea scrolling) and the page's own scroll when the keyboard opens leave it focused.
const TEXT_FIELD = 'textarea, input:not([type=hidden],[type=file],[type=checkbox],[type=radio],[type=range],[type=submit],[type=button])';

export function installInputBehavior(doc = document) {
  let start = null;
  doc.addEventListener('touchstart', (event) => {
    const active = doc.activeElement;
    const touch = event.touches[0];
    start = active?.matches?.(TEXT_FIELD + ', [contenteditable]') && touch && !active.contains(event.target)
      ? { x: touch.clientX, y: touch.clientY, field: active } : null;
  }, { passive: true });
  doc.addEventListener('touchmove', (event) => {
    if (!start) return;
    const touch = event.touches[0];
    if (touch && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 10) {
      if (doc.activeElement === start.field) start.field.blur();
      start = null;
    }
  }, { passive: true });
  doc.addEventListener('touchend', () => { start = null; }, { passive: true });
  doc.addEventListener('touchcancel', () => { start = null; }, { passive: true });
}

if (typeof document !== 'undefined') installInputBehavior();
