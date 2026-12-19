for (const button of document.querySelectorAll('.snippet button')) {
  const label = button.querySelector('span');
  const original = label.textContent;
  const code = button.closest('.snippet').querySelector('code');
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent.trimEnd());
      button.classList.add('copied');
      label.textContent = button.dataset.copied;
      setTimeout(() => {
        button.classList.remove('copied');
        label.textContent = original;
      }, 1800);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      label.textContent = 'Ctrl / ⌘ + C';
      setTimeout(() => { label.textContent = original; }, 3000);
    }
  });
}

const menu = document.querySelector('header details');
if (menu) {
  document.addEventListener('click', event => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
}

const links = [...document.querySelectorAll('aside a')];
const sections = [...document.querySelectorAll('article h2')];
function highlight() {
  const current = sections.findLastIndex(section => section.getBoundingClientRect().top <= 155);
  links.forEach((link, i) => {
    if (i === Math.max(current, 0)) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll', highlight, { passive: true });
highlight();

const picker = document.querySelector('.picker select');
picker.addEventListener('change', () => {
  const target = picker.selectedOptions[0].dataset.url;
  if (target) window.location.assign(target);
});
window.addEventListener('pageshow', () => {
  picker.value = picker.querySelector('option[selected]').value;
});
