const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Focus and background handling for the app's custom modal panels. */
export class ModalPanel {
  private static stack: ModalPanel[] = [];
  private returnFocus: HTMLElement | null = null;
  private siblingStates = new Map<HTMLElement, boolean>();

  constructor(private panel: HTMLElement, private onEscape: () => void) {
    panel.setAttribute('aria-modal', 'true');
    panel.tabIndex = -1;
    document.addEventListener('keydown', this.handleKeyDown, true);
    document.addEventListener('focusin', this.handleFocusIn);
  }

  open() {
    if (!this.panel.hidden) return;
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.panel.hidden = false;
    for (const sibling of Array.from(this.panel.parentElement?.children || [])) {
      if (!(sibling instanceof HTMLElement) || sibling === this.panel) continue;
      this.siblingStates.set(sibling, sibling.inert);
      sibling.inert = true;
    }
    this.panel.inert = false;
    ModalPanel.stack.push(this);
    this.focusFirst();
  }

  close() {
    if (this.panel.hidden) return;
    const index = ModalPanel.stack.lastIndexOf(this);
    if (index >= 0) ModalPanel.stack.splice(index, 1);
    this.panel.hidden = true;
    for (const [sibling, wasInert] of this.siblingStates) sibling.inert = wasInert;
    this.siblingStates.clear();
    if (this.returnFocus?.isConnected && !this.returnFocus.inert) this.returnFocus.focus();
    this.returnFocus = null;
  }

  destroy() {
    this.close();
    document.removeEventListener('keydown', this.handleKeyDown, true);
    document.removeEventListener('focusin', this.handleFocusIn);
  }

  private focusable(): HTMLElement[] {
    return Array.from(this.panel.querySelectorAll<HTMLElement>(focusableSelector))
      .filter(element => element.tabIndex >= 0 && element.getClientRects().length > 0);
  }

  private focusFirst() {
    (this.focusable()[0] || this.panel).focus();
  }

  private handleFocusIn = (event: FocusEvent) => {
    if (ModalPanel.stack.at(-1) !== this || this.panel.contains(event.target as Node)) return;
    this.focusFirst();
  };

  private handleKeyDown = (event: KeyboardEvent) => {
    if (ModalPanel.stack.at(-1) !== this) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.onEscape();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = this.focusable();
    if (!focusable.length) {
      event.preventDefault();
      this.panel.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable.at(-1)!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !this.panel.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !this.panel.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };
}
