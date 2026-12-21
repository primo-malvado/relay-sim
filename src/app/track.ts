/** Counts an event in GoatCounter (cookieless). A no-op until count.js has loaded, and on localhost. */
export function track(event: string): void {
  (window as { goatcounter?: { count?: (vars: { path: string; event: boolean }) => void } }).goatcounter?.count?.({ path: event, event: true });
}
