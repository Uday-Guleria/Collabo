// Copies text to the clipboard. Falls back to a temporary text box where the clipboard API isn't
// available (older browsers, or a page that isn't served over https). Returns whether it worked.
export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the text-box method */
  }
  const box = document.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', '');
  box.style.position = 'fixed';
  box.style.opacity = '0';
  document.body.appendChild(box);
  box.select();
  let ok = false;
  try {
    ok = !!document.execCommand?.('copy');
  } catch {
    ok = false;
  }
  box.remove();
  return ok;
}
