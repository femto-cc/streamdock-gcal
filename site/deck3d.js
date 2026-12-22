export function attachDeck3D(shellEl, chassisEl) {
  if (!shellEl || !chassisEl) return () => {};
  let enabled = true;

  const onMove = (e) => {
    if (!enabled) return;
    const rect = shellEl.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    const rx = (-y * 12).toFixed(2);
    const ry = (x * 14).toFixed(2);
    chassisEl.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
  };

  const onLeave = () => {
    chassisEl.style.transform = 'rotateX(0deg) rotateY(0deg)';
  };

  shellEl.addEventListener('pointermove', onMove);
  shellEl.addEventListener('pointerleave', onLeave);

  return {
    setEnabled(next) {
      enabled = Boolean(next);
      if (!enabled) onLeave();
    },
    destroy() {
      shellEl.removeEventListener('pointermove', onMove);
      shellEl.removeEventListener('pointerleave', onLeave);
    },
  };
}
