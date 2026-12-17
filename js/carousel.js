'use strict';
const tabs = [...document.querySelectorAll('.tab-btn')];
const galleries = [...document.querySelectorAll('.gallery')];
function activate(id) {
  tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.target === id)));
  galleries.forEach(gallery => { gallery.hidden = gallery.id !== id; });
}
tabs.forEach(tab => tab.addEventListener('click', () => activate(tab.dataset.target)));
galleries.forEach(gallery => {
  const items = [...gallery.querySelectorAll('.gallery-item')];
  const thumbs = gallery.querySelector('.gallery-thumbs');
  let current = 0;
  const buttons = items.map((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', `Работа ${index + 1}`);
    button.textContent = String(index + 1);
    const source = item.dataset.src || item.querySelector('img')?.getAttribute('src');
    if (source) {
      const image = new Image();
      image.alt = '';
      image.onload = () => {
        button.replaceChildren(image);
        if (item.dataset.src) {
          const full = image.cloneNode();
          full.alt = `${gallery.getAttribute('aria-label')} — работа ${index + 1}`;
          item.querySelector('.missing')?.replaceWith(full);
        }
      };
      image.src = source;
    }
    button.addEventListener('click', () => show(index, Math.sign(index - current)));
    thumbs.append(button);
    return button;
  });
  function show(index, direction = 0) {
    // Останавливаем предыдущее движение при быстрых кликах.
    if (window.gsap) {
      gsap.killTweensOf(items);
      gsap.set(items, { clearProps: 'opacity,transform' });
    }
    current = (index + items.length) % items.length;
    items.forEach((item, i) => { item.hidden = i !== current; });
    buttons.forEach((button, i) => button.setAttribute('aria-current', String(i === current)));
    gallery.querySelector('.gallery-count').textContent = `${current + 1} / ${items.length}`;
    if (direction && window.gsap && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Следующая работа появляется справа, предыдущая — слева.
      gsap.fromTo(items[current],
        { opacity: 0, x: direction * 45 },
        { opacity: 1, x: 0, duration: 0.45, ease: 'power2.out',
          overwrite: true, clearProps: 'opacity,transform' }
      );
    }
  }
  gallery.querySelector('.prev').addEventListener('click', () => show(current - 1, -1));
  gallery.querySelector('.next').addEventListener('click', () => show(current + 1, 1));
  show(0);
});
if (tabs.length) activate(tabs[0].dataset.target);
