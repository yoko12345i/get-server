// 差分描画のための最小限のヘルパー。
// 要素を作り直さず中身だけを合わせるので、フォーカス・選択中の文体・入力中の文案が再描画で失われない。

// 利用者やアニメーションが直接触る属性。描画側の HTML に合わせて消さない
const KEEP_ATTRS = new Set(['style']);

function parse(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content;
}

function syncTextarea(el, text) {
  if (text === el.defaultValue) return;
  // 保存前の編集が残っている間は、描画側の古い文案で上書きしない
  const dirty = el.value !== el.defaultValue && el.value !== text;
  if (!dirty) setTextarea(el, text);
}

export function setTextarea(el, text) {
  el.defaultValue = text;
  if (el.value !== text) el.value = text;
}

function morph(el, next) {
  if (el.isEqualNode(next)) return;
  for (const { name } of [...el.attributes]) {
    if (!next.hasAttribute(name) && !KEEP_ATTRS.has(name)) el.removeAttribute(name);
  }
  for (const { name, value } of next.attributes) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }
  if (el.tagName === 'TEXTAREA') return syncTextarea(el, next.defaultValue);
  morphChildren(el, next);
}

function morphChildren(el, next) {
  const before = [...el.childNodes];
  const after = [...next.childNodes];
  after.forEach((node, index) => {
    const current = before[index];
    if (!current) el.append(node);
    else if (current.nodeName !== node.nodeName) current.replaceWith(node);
    else if (current.nodeType === Node.ELEMENT_NODE) morph(current, node);
    else if (current.nodeValue !== node.nodeValue) current.nodeValue = node.nodeValue;
  });
  before.slice(after.length).forEach((node) => node.remove());
}

export const patchHtml = (el, html) => morphChildren(el, parse(html));

// entries（{ id, html }）の並びに合わせて container の子要素を更新する。同じ id の要素は使い回す
export function patchKeyed(container, entries, onCreate) {
  const existing = new Map([...container.children].map((el) => [el.dataset.id, el]));
  const focused = container.contains(document.activeElement) ? document.activeElement : null;

  const nodes = entries.map(({ id, html }) => {
    const next = parse(html).firstElementChild;
    const current = existing.get(id);
    if (!current) {
      onCreate?.(next, id);
      return next;
    }
    existing.delete(id);
    morph(current, next);
    return current;
  });

  for (const el of existing.values()) el.remove();
  nodes.forEach((node, index) => {
    if (container.children[index] !== node) container.insertBefore(node, container.children[index] || null);
  });

  // DOM の移動でフォーカスが外れた場合だけ戻す
  if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
export const prefersReducedMotion = () => reducedMotion.matches;

// update() の前後で位置が変わった要素を、元の位置から滑らせる。どこへ動いたかを目で追うためだけに使う
export function animateMoves(container, update, duration = 180) {
  if (prefersReducedMotion()) return update();

  const before = new Map([...container.children].map((el) => [el, el.getBoundingClientRect()]));
  update();
  for (const el of before.keys()) el.getAnimations().filter((a) => a.id === 'move').forEach((a) => a.cancel());

  const visible = (rect) => rect.bottom > 0 && rect.top < window.innerHeight;
  const moves = [...container.children]
    .filter((el) => before.has(el))
    .map((el) => ({ el, from: before.get(el), to: el.getBoundingClientRect() }))
    .filter(({ from, to }) => Math.abs(from.top - to.top) > 1 && (visible(from) || visible(to)));
  for (const { el, from, to } of moves) {
    el.animate([{ transform: `translateY(${from.top - to.top}px)` }, { transform: 'none' }], { id: 'move', duration, easing: 'ease-out' });
  }
}
