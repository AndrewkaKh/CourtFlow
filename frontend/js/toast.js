// Тосты: короткие сообщения внизу экрана. Закрываются сами и крестиком.
// Ошибка — другого цвета и с role="alert" (экранный диктор читает её сразу), остальное — role="status".

let box = null;

function container() {
  if (!box) {
    box = document.createElement('div');
    box.className = 'toasts';
    document.body.append(box);
  }
  return box;
}

export function toast(text, { error = false, timeout = error ? 7000 : 4000 } = {}) {
  const el = document.createElement('div');
  el.className = error ? 'toast error' : 'toast';
  el.setAttribute('role', error ? 'alert' : 'status');

  const body = document.createElement('span');
  body.className = 'toast-body';
  body.textContent = text;

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'toast-x';
  close.setAttribute('aria-label', 'Закрыть сообщение');
  close.textContent = '✕';

  const remove = () => el.remove();
  close.addEventListener('click', remove);
  el.append(body, close);

  // Новое сообщение заменяет прежние: на экране одно, читать не нужно стопку.
  container().replaceChildren(el);
  setTimeout(remove, timeout);
  return el;
}
