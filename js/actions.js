/* ============================================================
   Buttons and forms (2026-12-30)
   ------------------------------------------------------------
   The pages hold no JavaScript of their own, not even onclick="...": the security rule in
   _headers / worker.js (Content-Security-Policy) blocks code written inside a page, so code
   that someone manages to slip into a page will not run either.

   HTML:  <button data-on-click="removeItem" data-arg="3">
   JS:    onAction({ removeItem: el => removeItem(Number(el.dataset.arg)) });

   Works for data-on-click, data-on-submit, data-on-input and data-on-change, also for
   elements added later. Load this file before every other script.
   ============================================================ */
const pageActions = new Map();
function onAction(actions) {
  for (const [name, run] of Object.entries(actions)) pageActions.set(name, run);
}
['click', 'submit', 'input', 'change'].forEach(type => {
  document.addEventListener(type, e => {
    const el = e.target instanceof Element && e.target.closest(`[data-on-${type}]`);
    if (!el || el.disabled) return;
    const name = el.getAttribute(`data-on-${type}`);
    const run = pageActions.get(name);
    if (run) run(el, e);
    else console.error('No action named', name);
  });
});
