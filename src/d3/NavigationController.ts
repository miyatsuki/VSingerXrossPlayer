import { Category, Song } from '../types';

export interface NavigationState {
  cursorX: number;
  cursorY: number;
}

export type NavigationCallback = (state: NavigationState, currentItem: Song | null) => void;

export class NavigationController {
  private state: NavigationState = { cursorX: 0, cursorY: 0 };
  private categories: Category[] = [];
  private listeners: Set<NavigationCallback> = new Set();
  private isEnabled = true;

  constructor(categories: Category[]) {
    this.categories = categories;
    this.setupKeyboardListeners();
  }

  updateCategories(categories: Category[]) {
    const previousCategory = this.getCurrentCategory();
    const previousItem = this.getCurrentItem();
    this.categories = categories;
    if (categories.length > 0) {
      const preservedIndex = categories.findIndex(category => category.id === previousCategory?.id);
      this.state.cursorX = preservedIndex >= 0 ? preservedIndex : 0;

      const currentCat = categories[this.state.cursorX];
      if (currentCat && currentCat.items.length > 0) {
        const itemIndex = currentCat.items.findIndex(item => item.id === previousItem?.id);
        this.state.cursorY = itemIndex >= 0 ? itemIndex : 0;
      } else {
        this.state.cursorY = 0;
      }
    } else {
      this.state = { cursorX: 0, cursorY: 0 };
    }
    this.notifyListeners();
  }

  getState(): NavigationState {
    return { ...this.state };
  }

  getCurrentItem(): Song | null {
    const { cursorX, cursorY } = this.state;
    if (cursorX < 0 || cursorX >= this.categories.length) return null;
    const category = this.categories[cursorX];
    if (!category || cursorY < 0 || cursorY >= category.items.length) return null;
    return category.items[cursorY];
  }

  getCurrentCategory(): Category | null {
    const { cursorX } = this.state;
    if (cursorX < 0 || cursorX >= this.categories.length) return null;
    return this.categories[cursorX];
  }

  select(categoryId: string, videoId?: string): boolean {
    const cursorX = this.categories.findIndex(category => category.id === categoryId);
    if (cursorX < 0) return false;
    const cursorY = videoId ? this.categories[cursorX].items.findIndex(item => item.id === videoId) : 0;
    if (videoId && cursorY < 0) return false;
    this.state = { cursorX, cursorY: Math.max(0, cursorY) };
    this.notifyListeners();
    return true;
  }

  addListener(callback: NavigationCallback) {
    this.listeners.add(callback);
  }

  removeListener(callback: NavigationCallback) {
    this.listeners.delete(callback);
  }

  enable() {
    this.isEnabled = true;
  }

  disable() {
    this.isEnabled = false;
  }

  private notifyListeners() {
    const currentItem = this.getCurrentItem();
    this.listeners.forEach(listener => listener(this.state, currentItem));
  }

  private setupKeyboardListeners() {
    window.addEventListener('keydown', this.handleKeyDown);
  }

  destroy() {
    window.removeEventListener('keydown', this.handleKeyDown);
    this.listeners.clear();
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (!this.isEnabled) return;
    const target = e.target as HTMLElement | null;
    if (target?.matches('input, select, textarea, [contenteditable="true"]')
      || target?.closest('dialog, [role="dialog"], [aria-label="再生プレーヤー"]')) return;

    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        this.moveHorizontal(-1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        this.moveHorizontal(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.moveVertical(-1);
        break;
      case 'ArrowDown':
        e.preventDefault();
        this.moveVertical(1);
        break;
    }
  };

  private moveHorizontal(direction: -1 | 1) {
    if (this.categories.length === 0) return;

    const newX = (this.state.cursorX + direction + this.categories.length) % this.categories.length;
    const targetCategory = this.categories[newX];
    const itemsLength = targetCategory?.items.length ?? 0;
    const newY = itemsLength > 0 ? Math.min(this.state.cursorY, itemsLength - 1) : 0;

    this.state = { cursorX: newX, cursorY: newY };
    this.notifyListeners();
  }

  private moveVertical(direction: -1 | 1) {
    const currentCategory = this.categories[this.state.cursorX];
    if (!currentCategory || currentCategory.items.length === 0) return;

    const length = currentCategory.items.length;
    const newY = (this.state.cursorY + direction + length) % length;

    this.state = { ...this.state, cursorY: newY };
    this.notifyListeners();
  }
}
