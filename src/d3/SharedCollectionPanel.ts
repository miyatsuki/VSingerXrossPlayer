import type { Song } from '../types';
import { LibraryStore } from '../storage/libraryStore';
import type { SharedCollection } from '../state/sharedCollection';
import './libraryPanel.css';

export class SharedCollectionPanel {
  private panel: HTMLDivElement;
  private heading: HTMLHeadingElement;
  private list: HTMLOListElement;
  private status: HTMLParagraphElement;
  private shared: SharedCollection | null = null;
  private saveButton: HTMLButtonElement;
  private returnFocus: HTMLElement | null = null;

  constructor(parent: HTMLElement, private songs: Map<string, Song>, private store: LibraryStore,
    private onListen: (shared: SharedCollection) => void) {
    this.panel = document.createElement('div');
    this.panel.className = 'library-panel shared-collection-panel';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', '共有された選曲集');
    const header = document.createElement('div');
    header.className = 'library-panel-header';
    this.heading = document.createElement('h2');
    header.append(this.heading, this.button('閉じる', () => this.hide()));
    const note = document.createElement('p');
    note.textContent = '内容を確認してから聴くか、この端末に保存できます。リンクを開いただけでは再生・保存しません。';
    this.list = document.createElement('ol');
    this.status = document.createElement('p');
    this.status.setAttribute('role', 'status');
    const actions = document.createElement('div');
    actions.className = 'shared-collection-actions';
    actions.append(this.button('この選曲集を聴く', () => {
      if (!this.shared) return;
      const shared = this.shared;
      this.hide();
      this.onListen(shared);
    }));
    this.saveButton = this.button('自分の選曲集に保存', () => {
      if (!this.shared) return;
      try {
        this.store.saveCollection(this.shared.name, this.shared.entries.map(entry => ({
          ...entry, entryId: crypto.randomUUID(),
        })));
        this.status.textContent = 'マイライブラリに保存しました';
        this.saveButton.disabled = true;
      } catch (error) {
        this.status.textContent = error instanceof Error ? error.message : '保存できませんでした';
      }
    });
    actions.appendChild(this.saveButton);
    this.panel.append(header, note, this.list, actions, this.status);
    parent.appendChild(this.panel);
    document.addEventListener('keydown', this.handleKeyDown);
  }

  show(shared: SharedCollection) {
    if (this.panel.hidden) this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.shared = shared;
    this.heading.textContent = `${shared.name}（${shared.entries.length}本）`;
    this.list.replaceChildren();
    for (const entry of shared.entries) {
      const item = document.createElement('li');
      const song = this.songs.get(entry.videoId);
      const range = entry.startSeconds !== undefined
        ? ` · ${Math.floor(entry.startSeconds)}秒${entry.endSeconds !== undefined ? `〜${Math.floor(entry.endSeconds)}秒` : 'から'}` : '';
      item.textContent = `${song?.title || entry.videoId}${range}${song ? '' : '（現在のカタログにない動画）'}`;
      this.list.appendChild(item);
    }
    this.status.textContent = '';
    this.saveButton.disabled = false;
    this.panel.hidden = false;
    this.panel.querySelector('button')?.focus();
  }

  hide() {
    if (this.panel.hidden) return;
    this.panel.hidden = true;
    this.returnFocus?.focus();
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = label; button.onclick = action;
    return button;
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !this.panel.hidden) { event.preventDefault(); this.hide(); }
  };

  destroy() {
    document.removeEventListener('keydown', this.handleKeyDown);
    this.panel.remove();
  }
}
