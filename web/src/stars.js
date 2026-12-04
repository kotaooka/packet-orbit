export function startStars(getTheme, getReduced) {
  const layers = [['stars1', 260, 1.1, 10], ['stars2', 90, 1.9, 24]].map(([id, n, s, depth]) => {
    const c = document.createElement('canvas');
    c.className = 'stars';
    c.id = id;
    c.setAttribute('aria-hidden', 'true');
    document.body.prepend(c);
    return { c, n, s, depth };
  });
  let lastTheme = null;
  function paint() {
    const dark = getTheme() === 'dark';
    lastTheme = getTheme();
    for (const { c, n, s } of layers) {
      c.width = innerWidth + 80; c.height = innerHeight + 80;
      const g = c.getContext('2d');
      let seed = c.id.length * 977 + n;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < n; i++) {
        g.globalAlpha = 0.25 + rnd() * 0.7;
        g.fillStyle = dark ? (rnd() > 0.8 ? '#C9C2FF' : '#FFFFFF') : '#7A70D8';
        g.beginPath(); g.arc(rnd() * c.width, rnd() * c.height, rnd() * s, 0, 7); g.fill();
      }
    }
  }
  paint();
  let t;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(paint, 150); });
  new MutationObserver(() => { if (getTheme() !== lastTheme) paint(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  addEventListener('pointermove', e => {
    if (getReduced()) return;
    const dx = e.clientX / innerWidth - 0.5, dy = e.clientY / innerHeight - 0.5;
    for (const { c, depth } of layers) c.style.transform = `translate(${dx * -depth}px, ${dy * -depth}px)`;
  });
}
