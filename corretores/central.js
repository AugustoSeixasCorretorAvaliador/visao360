'use strict';

const dialog = document.querySelector('dialog');
const player = dialog.querySelector('video');
const title = document.querySelector('#video-titulo');
const status = document.querySelector('#status');
let statusTimer;

for (const link of document.querySelectorAll('[data-preview]')) {
  link.addEventListener('click', event => {
    if (typeof dialog.showModal !== 'function' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    title.textContent = link.closest('article').querySelector('h3').textContent;
    player.src = link.href;
    dialog.showModal();
    player.play().catch(() => {});
  });
}

dialog.addEventListener('close', () => {
  player.pause();
  player.removeAttribute('src');
  player.load();
});

for (const button of document.querySelectorAll('[data-copy]')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const address = new URL(button.dataset.copy, document.baseURI).href;
    try {
      await navigator.clipboard.writeText(address);
      status.textContent = 'Link copiado.';
      status.hidden = false;
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { status.hidden = true; }, 2200);
    } catch {
      window.prompt('Copie o link do material:', address);
    }
  });
}
