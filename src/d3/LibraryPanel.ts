import type { Category, Singer, Song } from '../types';
import { LibraryStore, libraryImportNotice, maxLibraryFileBytes, parseLibrary, storageUnavailableMessage } from '../storage/libraryStore';
import type { LibraryData, Moment, SavedCollection } from '../storage/libraryStore';
import { formatVideoMomentHash } from '../state/browseRoute';
import { formatSharedCollectionHash } from '../state/sharedCollection';
import { shareWithCopy } from '../utils/shareLink';
import { LocalMetrics, summarizeMetrics } from '../metrics/localMetrics';
import { ModalPanel } from './ModalPanel';
import './libraryPanel.css';

export class LibraryPanel {
  private panel: HTMLDivElement;
  private content: HTMLDivElement;
  private status: HTMLParagraphElement;
  private unsubscribe: () => void;
  private modal: ModalPanel;

  constructor(parent: HTMLElement, private store: LibraryStore, private songs: Map<string, Song>,
    private singers: Map<string, Singer>, private originals: Map<string, Category>,
    private onPlay: (song: Song, source: 'saved' | 'history') => void, private onOriginal: (category: Category) => void,
    private onSinger: (name: string) => void, private onMoment: (moment: Moment) => void,
    private onCollection: (collection: SavedCollection) => void, private metrics: LocalMetrics) {
    this.panel = document.createElement('div');
    this.panel.className = 'library-panel';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', 'マイライブラリ');
    const header = document.createElement('div');
    header.className = 'library-panel-header';
    const title = document.createElement('h2');
    title.textContent = 'マイライブラリ';
    header.append(title, this.button('閉じる', () => this.hide()));
    const note = document.createElement('p');
    note.textContent = store.isPersistent() ? 'この端末に保存されます。' : storageUnavailableMessage;
    this.status = document.createElement('p');
    this.status.setAttribute('role', 'status');
    this.content = document.createElement('div');
    this.panel.append(header, note, this.status, this.content);
    parent.appendChild(this.panel);
    this.modal = new ModalPanel(this.panel, () => this.hide());
    this.unsubscribe = store.subscribe(() => { if (!this.panel.hidden) this.render(); });
  }

  show() {
    this.render();
    this.modal.open();
  }
  hide() { this.modal.close(); }

  private render() {
    try {
      const data = this.store.read();
      this.status.textContent = '';
      this.content.replaceChildren();
      const favorites = data.favorites.filter(item => item.ref.kind === 'video').map(item => item.ref.id);
      this.section('お気に入りの歌唱', favorites, videoId => this.store.toggleFavorite({ kind: 'video', id: videoId }));
      this.section('あとで聴く', data.watchLater.map(item => item.videoId), videoId => this.store.toggleWatchLater(videoId));
      const originalFavorites = data.favorites.filter(item => item.ref.kind === 'song');
      const originalHeading = document.createElement('h3');
      originalHeading.textContent = `お気に入りの原曲（${originalFavorites.length}曲）`;
      this.content.appendChild(originalHeading);
      for (const item of originalFavorites) {
        const original = this.originals.get(item.ref.id);
        const row = document.createElement('div');
        row.className = 'library-row';
        const label = document.createElement('span');
        label.textContent = original
          ? `${original.title} · ${original.artist || '原曲アーティスト未登録'} · ${original.items.length}本のカバー`
          : `${item.ref.id}（現在のカタログにない原曲）`;
        row.appendChild(label);
        if (original) row.appendChild(this.button('歌唱を聴き比べ', () => {
          this.hide(); this.onOriginal(original);
        }));
        row.appendChild(this.button('解除', () => this.store.toggleFavorite(item.ref)));
        this.content.appendChild(row);
      }
      const singerFavorites = data.favorites.filter(item => item.ref.kind === 'singer');
      const singerHeading = document.createElement('h3');
      singerHeading.textContent = `お気に入りの歌い手（${singerFavorites.length}人）`;
      this.content.appendChild(singerHeading);
      for (const item of singerFavorites) {
        const singer = this.singers.get(item.ref.id);
        const row = document.createElement('div');
        row.className = 'library-row';
        const label = document.createElement('span');
        label.textContent = singer?.name || `${item.ref.id}（現在のカタログにない歌い手）`;
        row.appendChild(label);
        if (singer) row.appendChild(this.button('作品を見る', () => { this.hide(); this.onSinger(singer.name); }));
        row.appendChild(this.button('解除', () => this.store.toggleFavorite(item.ref)));
        this.content.appendChild(row);
      }
      const historyHeading = document.createElement('h3');
      historyHeading.textContent = `再生履歴（${data.history.length}本）`;
      const historyToggle = this.button(data.recordHistory ? '履歴の記録を停止' : '履歴の記録を再開',
        () => this.store.setRecordHistory(!data.recordHistory));
      this.content.append(historyHeading, historyToggle);
      for (const item of data.history) {
        const song = this.songs.get(item.videoId);
        const row = document.createElement('div');
        row.className = 'library-row';
        const label = document.createElement('span');
        label.textContent = `${song?.title || item.videoId} · ${item.viewed ? '視聴済み' : '未聴'} · ${Math.floor(item.playedSeconds)}秒`;
        row.appendChild(label);
        if (song) row.appendChild(this.button('再生', () => { this.hide(); this.onPlay(song, 'history'); }));
        row.appendChild(this.button(item.viewed ? '未聴に戻す' : '視聴済みにする',
          () => this.store.setViewed(item.videoId, !item.viewed)));
        row.appendChild(this.button('履歴から削除', () => this.store.removeHistory(item.videoId)));
        this.content.appendChild(row);
      }
      const momentHeading = document.createElement('h3');
      momentHeading.textContent = `好きな瞬間（${data.moments.length}件）`;
      this.content.appendChild(momentHeading);
      for (const moment of data.moments) {
        const row = document.createElement('div');
        row.className = 'library-row';
        const label = document.createElement('span');
        label.textContent = `${moment.label} · ${this.songs.get(moment.videoId)?.title || moment.videoId} · ${Math.floor(moment.startSeconds)}秒`;
        row.appendChild(label);
        if (moment.note) {
          const note = document.createElement('small');
          note.textContent = moment.note;
          row.appendChild(note);
        }
        if (this.songs.has(moment.videoId)) row.appendChild(this.button('ここから再生', () => { this.hide(); this.onMoment(moment); }));
        const hash = formatVideoMomentHash(moment.videoId, Math.floor(moment.startSeconds));
        if (hash) {
          const link = document.createElement('a');
          link.href = hash;
          link.textContent = 'アプリ内リンク';
          link.title = '個人メモはリンクに含まれません';
          link.onclick = () => this.hide();
          row.appendChild(link);
        }
        const youtube = document.createElement('a');
        youtube.href = `https://www.youtube.com/watch?v=${encodeURIComponent(moment.videoId)}&t=${Math.floor(moment.startSeconds)}s`;
        youtube.target = '_blank'; youtube.rel = 'noopener noreferrer'; youtube.textContent = 'YouTube';
        row.append(youtube, this.button('編集', () => this.showMomentEditor(row, moment)));
        if (hash) row.appendChild(this.button('リンクをコピー', () => {
          void this.copyAppLink(row, hash, 'メモを含まないリンクをコピーしました');
        }));
        if (hash) {
          const includeNote = document.createElement('input');
          includeNote.type = 'checkbox';
          const noteOption = document.createElement('label');
          noteOption.append(includeNote, '個人メモも共有文に含める');
          if (moment.note) row.appendChild(noteOption);
          row.appendChild(this.button('この瞬間を共有', () => {
            void this.shareAppLink(row, hash, moment.label,
              includeNote.checked ? moment.note : undefined);
          }));
        }
        row.appendChild(this.button('削除', () => this.store.removeMoment(moment.id)));
        this.content.appendChild(row);
      }
      const collectionHeading = document.createElement('h3');
      collectionHeading.textContent = `選曲集（${data.collections.length}件）`;
      this.content.appendChild(collectionHeading);
      for (const collection of data.collections) {
        const row = document.createElement('div');
        row.className = 'library-row';
        const label = document.createElement('span');
        const missing = collection.entries.filter(entry => !this.songs.has(entry.videoId)).length;
        label.textContent = `${collection.name} · ${collection.entries.length}本${missing ? `（未収録 ${missing}本）` : ''}`;
        row.append(label, this.button('再生キューに開く', () => {
          this.hide();
          this.onCollection(collection);
        }), this.button('共有リンクをコピー', () => {
          try {
            const hash = formatSharedCollectionHash(collection);
            void this.copyAppLink(row, hash, '選曲集のリンクをコピーしました');
          } catch (error) {
            this.status.textContent = error instanceof Error ? error.message : 'リンクを作れませんでした';
          }
        }), this.button('選曲集を共有', () => {
          try {
            const hash = formatSharedCollectionHash(collection);
            void this.shareAppLink(row, hash, collection.name);
          } catch (error) {
            this.status.textContent = error instanceof Error ? error.message : 'リンクを作れませんでした';
          }
        }), this.button('名前・説明を編集', () => this.showCollectionEditor(row, collection)),
        this.button('削除', () => this.store.removeCollection(collection.id)));
        if (collection.description) {
          const description = document.createElement('p');
          description.className = 'library-collection-description';
          description.textContent = collection.description;
          row.appendChild(description);
        }
        this.content.appendChild(row);
      }
      this.renderDataTransfer(data);
      this.renderMetrics();
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : 'ライブラリを読み込めませんでした';
      this.content.replaceChildren();
      this.renderDataTransfer(null);
      this.renderMetrics();
    }
  }

  private showMomentEditor(row: HTMLDivElement, moment: Moment) {
    if (row.querySelector('form')) return;
    const form = document.createElement('form');
    form.className = 'library-moment-editor';
    const label = document.createElement('input');
    label.setAttribute('aria-label', '好きな瞬間の名前');
    label.maxLength = 80;
    label.value = moment.label;
    const start = document.createElement('input');
    start.type = 'number'; start.min = '0'; start.step = '1'; start.required = true;
    start.setAttribute('aria-label', '開始秒');
    start.value = String(moment.startSeconds);
    const end = document.createElement('input');
    end.type = 'number'; end.min = '0'; end.step = '1';
    end.setAttribute('aria-label', '終了秒（任意）');
    end.value = moment.endSeconds === undefined ? '' : String(moment.endSeconds);
    const note = document.createElement('textarea');
    note.setAttribute('aria-label', '個人メモ');
    note.maxLength = 500;
    note.value = moment.note;
    const message = document.createElement('span');
    message.setAttribute('role', 'status');
    form.onsubmit = event => {
      event.preventDefault();
      try {
        this.store.updateMoment(moment.id, {
          startSeconds: Number(start.value), endSeconds: end.value ? Number(end.value) : undefined,
          label: label.value.trim(), note: note.value.trim(),
        });
        this.status.textContent = '好きな瞬間を更新しました';
      } catch (error) {
        message.textContent = error instanceof Error ? error.message : '更新できませんでした';
      }
    };
    const save = document.createElement('button');
    save.type = 'submit'; save.textContent = '変更を保存';
    form.append(label, start, end, note, save, this.button('キャンセル', () => form.remove()), message);
    row.appendChild(form);
    label.focus();
  }

  private showCollectionEditor(row: HTMLDivElement, collection: SavedCollection) {
    if (row.querySelector('form')) return;
    const form = document.createElement('form');
    form.className = 'library-moment-editor';
    const name = document.createElement('input');
    name.setAttribute('aria-label', '選曲集の名前');
    name.maxLength = 80;
    name.required = true;
    name.value = collection.name;
    const description = document.createElement('textarea');
    description.setAttribute('aria-label', '選曲集の説明');
    description.maxLength = 500;
    description.value = collection.description;
    const message = document.createElement('span');
    message.setAttribute('role', 'status');
    form.onsubmit = event => {
      event.preventDefault();
      try {
        this.store.updateCollectionDetails(collection.id, name.value, description.value);
        this.status.textContent = '選曲集を更新しました';
      } catch (error) {
        message.textContent = error instanceof Error ? error.message : '更新できませんでした';
      }
    };
    const save = document.createElement('button');
    save.type = 'submit'; save.textContent = '変更を保存';
    form.append(name, description, save, this.button('キャンセル', () => form.remove()), message);
    row.appendChild(form);
    name.focus();
  }

  private async copyAppLink(row: HTMLDivElement, hash: string, successText: string) {
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    const result = await shareWithCopy(url, '', undefined, text => this.copyText(text),
      method => this.metrics.record({ type: 'share_success', method }));
    if (result === 'copied') {
      this.status.textContent = successText;
    } else {
      this.showManualLink(row, url);
    }
  }

  private async shareAppLink(row: HTMLDivElement, hash: string, title: string, description?: string) {
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    const share = typeof navigator.share === 'function' ? navigator.share.bind(navigator) : undefined;
    const result = await shareWithCopy(url, title, share, text => this.copyText(text),
      method => this.metrics.record({ type: 'share_success', method }), description);
    if (result === 'shared') this.status.textContent = '共有メニューにリンクを渡しました';
    else if (result === 'cancelled') this.status.textContent = '共有をキャンセルしました';
    else if (result === 'copied') this.status.textContent = description
      ? '共有文とリンクをコピーしました' : '共有リンクをコピーしました';
    else if (description) this.showManualShareText(row, `${description}\n${url}`);
    else this.showManualLink(row, url);
  }

  private copyText(text: string): Promise<void> {
    if (!navigator.clipboard?.writeText) return Promise.reject(new Error('コピーを利用できません'));
    return navigator.clipboard.writeText(text);
  }

  private showManualLink(row: HTMLDivElement, url: string) {
    const fallback = row.querySelector<HTMLInputElement>('input[aria-label="コピー用のアプリ内リンク"]')
      || document.createElement('input');
    fallback.type = 'text'; fallback.readOnly = true;
    fallback.setAttribute('aria-label', 'コピー用のアプリ内リンク');
    fallback.value = url;
    if (!fallback.isConnected) row.appendChild(fallback);
    fallback.select();
    this.status.textContent = '自動コピーできませんでした。選択されたリンクをコピーしてください';
  }

  private showManualShareText(row: HTMLDivElement, value: string) {
    const fallback = row.querySelector<HTMLTextAreaElement>('textarea[aria-label="コピー用の共有文"]')
      || document.createElement('textarea');
    fallback.readOnly = true;
    fallback.setAttribute('aria-label', 'コピー用の共有文');
    fallback.value = value;
    if (!fallback.isConnected) row.appendChild(fallback);
    fallback.select();
    this.status.textContent = '自動コピーできませんでした。選択された共有文をコピーしてください';
  }

  private renderDataTransfer(current: LibraryData | null) {
    const section = document.createElement('section');
    section.className = 'library-transfer';
    const heading = document.createElement('h3');
    heading.textContent = 'データの書き出し・読み込み';
    const note = document.createElement('p');
    note.textContent = current
      ? 'この端末の保存内容をJSONファイルに書き出せます。読み込みは現在の内容をすべて置き換えます。'
      : '保存内容を読み取れません。まず元データを退避できます。正常なJSONを読み込むと現在の内容を置き換えます。';
    const exportButton = this.button(current ? 'JSONを書き出す' : '元データを退避する', () => {
      try {
        const raw = current ? this.store.exportJson() : this.store.rawJson();
        if (raw === null) throw new Error('退避するデータがありません');
        const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `vsinger-xross-library-${current ? '' : 'raw-'}${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.status.textContent = 'ライブラリを書き出しました';
      } catch (error) {
        this.status.textContent = error instanceof Error ? error.message : '書き出せませんでした';
      }
    });
    const label = document.createElement('label');
    label.textContent = 'JSONファイルを選ぶ';
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    const preview = document.createElement('div');
    preview.className = 'library-import-preview';
    input.onchange = async () => {
      preview.replaceChildren();
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > maxLibraryFileBytes) {
        this.status.textContent = 'ライブラリのファイルは2MBまでです';
        return;
      }
      try {
        const raw = await file.text();
        const incoming = parseLibrary(raw);
        const detail = document.createElement('p');
        detail.textContent = `読み込み内容: お気に入り ${incoming.favorites.length}件、あとで聴く ${incoming.watchLater.length}件、履歴 ${incoming.history.length}件、好きな瞬間 ${incoming.moments.length}件、選曲集 ${incoming.collections.length}件。${current ? `現在の内容: お気に入り ${current.favorites.length}件、あとで聴く ${current.watchLater.length}件、履歴 ${current.history.length}件、好きな瞬間 ${current.moments.length}件、選曲集 ${current.collections.length}件。` : '現在の内容は読み取れません。'}`;
        const importNotice = libraryImportNotice(raw);
        if (importNotice) {
          const notice = document.createElement('p');
          notice.textContent = importNotice;
          preview.appendChild(notice);
        }
        const apply = this.button('現在のライブラリを置き換えて読み込む', () => {
          try {
            this.store.replaceFromJson(raw);
            this.status.textContent = 'ライブラリを読み込みました';
          } catch (error) {
            this.status.textContent = error instanceof Error ? error.message : '読み込めませんでした';
          }
        });
        preview.append(detail, apply);
        this.status.textContent = '内容を確認してから読み込んでください';
      } catch (error) {
        this.status.textContent = error instanceof Error ? error.message : '読み込めませんでした';
      }
    };
    label.appendChild(input);
    section.append(heading, note, exportButton, label, preview);
    this.content.appendChild(section);
  }

  private renderMetrics() {
    const section = document.createElement('section');
    section.className = 'library-transfer';
    const heading = document.createElement('h3');
    heading.textContent = '利用状況の記録（任意）';
    const note = document.createElement('p');
    note.textContent = '評価用にこの端末だけへ記録します。初期設定はオフです。検索語と個人メモは記録しません。書き出すJSONには動画・歌い手のIDと操作時刻が含まれます。';
    section.append(heading, note);
    try {
      const data = this.metrics.read();
      const summary = summarizeMetrics(data);
      section.appendChild(this.button(data.enabled ? '利用状況の記録を停止' : '利用状況の記録を開始', () => {
        try {
          this.metrics.setEnabled(!data.enabled);
          this.render();
          this.status.textContent = data.enabled ? '利用状況の記録を停止しました' : 'この端末で利用状況の記録を開始しました';
        } catch (error) {
          this.status.textContent = error instanceof Error ? error.message : '利用状況の設定を変更できませんでした';
        }
      }));
      const detail = document.createElement('p');
      const firstPlay = summary.firstPlayback.averageSeconds === null ? '初回再生は未計測'
        : `初回再生 ${summary.firstPlayback.observedSessions}セッション・平均${summary.firstPlayback.averageSeconds}秒`;
      detail.textContent = `記録済み ${summary.sessions}セッション（未再生 ${summary.sessionsWithoutPlayback}）。${firstPlay}。聴き比べ ${summary.comparisons.listenedToTwoCovers}/${summary.comparisons.eligibleSessions}、未聴歌い手を再生後に保存 ${summary.discoverySaves.savedAfterPlay}/${summary.discoverySaves.unheardSingerPlays}（履歴不明 ${summary.discoverySaves.missingHistoryPlays}再生）、別セッションの保存から再生 ${summary.savedRevisits.confirmedDifferentSession}件（以前の保存記録なし ${summary.savedRevisits.priorSaveUnknown}件）、共有成功 ${summary.successfulShares.shared + summary.successfulShares.copied}件。古い記録の削除 ${summary.droppedSessions}セッション。`;
      section.appendChild(detail);
      section.appendChild(this.button('利用状況JSONを書き出す', () => {
        try {
          const url = URL.createObjectURL(new Blob([this.metrics.exportJson()], { type: 'application/json' }));
          const link = document.createElement('a');
          link.href = url;
          link.download = `vsinger-xross-usage-${new Date().toISOString().slice(0, 10)}.json`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          this.status.textContent = '利用状況をこの端末へ書き出しました';
        } catch (error) {
          this.status.textContent = error instanceof Error ? error.message : '書き出せませんでした';
        }
      }));
      if (data.events.length) section.appendChild(this.button('利用状況の記録を削除', () => {
        if (!window.confirm('利用状況の記録だけをこの端末から削除しますか？ お気に入りや履歴は残ります。')) return;
        try { this.metrics.clear(); this.render(); this.status.textContent = '利用状況の記録を削除しました'; }
        catch (error) { this.status.textContent = error instanceof Error ? error.message : '削除できませんでした'; }
      }));
    } catch {
      const error = document.createElement('p');
      error.textContent = '利用状況のデータを読み取れません。お気に入りや再生には影響しません。';
      section.appendChild(error);
    }
    this.content.appendChild(section);
  }

  private section(title: string, videoIds: string[], remove: (videoId: string) => void) {
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = `${title}（${videoIds.length}本）`;
    section.appendChild(heading);
    if (!videoIds.length) {
      const empty = document.createElement('p');
      empty.textContent = 'まだありません。曲を選んで保存してください。';
      section.appendChild(empty);
    }
    for (const videoId of videoIds) {
      const song = this.songs.get(videoId);
      const row = document.createElement('div');
      row.className = 'library-row';
      const label = document.createElement('span');
      label.textContent = song ? `${song.title} · ${song.singers?.join(' / ') || song.singer_name || ''}`
        : `${videoId}（現在のカタログにない動画）`;
      row.appendChild(label);
      if (song) row.appendChild(this.button('再生', () => { this.hide(); this.onPlay(song, 'saved'); }));
      const link = document.createElement('a');
      link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'YouTube';
      row.append(link, this.button('解除', () => {
        try { remove(videoId); } catch (error) {
          this.status.textContent = error instanceof Error ? error.message : '保存できませんでした';
        }
      }));
      section.appendChild(row);
    }
    this.content.appendChild(section);
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = action;
    return button;
  }

  destroy() {
    this.unsubscribe();
    this.modal.destroy();
    this.panel.remove();
  }
}
