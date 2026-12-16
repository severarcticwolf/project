'use strict';
const burger = document.querySelector('#burger');
const nav = document.querySelector('#nav');
if (burger && nav) {
  document.documentElement.classList.add('js-menu');
  function setMenu(open) {
    nav.classList.toggle('active', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
  }
  burger.addEventListener('click', () => setMenu(!nav.classList.contains('active')));
  nav.addEventListener('click', event => { if (event.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('active')) { setMenu(false); burger.focus(); }
  });
}
