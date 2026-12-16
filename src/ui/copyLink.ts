/** Puts a link in the address bar and on the clipboard. Returns false if copying was blocked. */
export async function copyLink(url: string): Promise<boolean> {
  history.replaceState(null, '', url);
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    return false;
  }
}
