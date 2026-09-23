import { ModalPanel } from './ModalPanel';
import './welcomePanel.css';

const dismissedKey = 'vsxp:welcome-dismissed:v1';

export class WelcomePanel {
  private trigger: HTMLButtonElement;
  private panel: HTMLDivElement;
  private modal: ModalPanel;

  constructor(parent: HTMLElement, private onSongs: () => void,
    private onSingers: () => void, private onOmakase: () => void) {
    this.trigger = document.createElement('button');
    this.trigger.type = 'button';
    this.trigger.className = 'welcome-trigger';
    this.trigger.textContent = '使い方';
    this.trigger.onclick = () => this.modal.open();

    this.panel = document.createElement('div');
    this.panel.className = 'welcome-panel';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-labelledby', 'welcome-title');
    const heading = document.createElement('h2');
    heading.id = 'welcome-title';
    heading.textContent = '歌ってみたを、どこから聴く？';
    const description = document.createElement('p');
    description.textContent = '好きな曲や歌い手からカバーを探せます。選んだ動画を再生したり、同じ曲の歌唱を聴き比べたりできます。';
    const choices = document.createElement('div');
    choices.className = 'welcome-choices';
    choices.append(
      this.choice('好きな曲から', '曲名を検索して、別々の歌い手によるカバーを比べる', onSongs),
      this.choice('好きな歌い手から', '歌い手の作品を探して、次の1曲を選ぶ', onSingers),
      this.choice('おまかせで出会う', '収録曲から理由つきの候補を見つける', onOmakase),
    );
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'welcome-close';
    close.textContent = '案内を閉じて見てみる';
    close.onclick = () => this.close();
    this.panel.append(heading, description, choices, close);
    parent.append(this.trigger, this.panel);
    this.modal = new ModalPanel(this.panel, () => this.close());
  }

  showOnFirstVisit() {
    try {
      if (window.localStorage.getItem(dismissedKey) === '1') return;
    } catch { /* Storage may be unavailable; the guide remains dismissible. */ }
    this.modal.open();
  }

  destroy() {
    this.modal.destroy();
    this.trigger.remove();
    this.panel.remove();
  }

  private choice(title: string, description: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    const label = document.createElement('strong');
    label.textContent = title;
    const detail = document.createElement('span');
    detail.textContent = description;
    button.append(label, detail);
    button.onclick = () => { this.close(); action(); };
    return button;
  }

  private close() {
    this.modal.close();
    try { window.localStorage.setItem(dismissedKey, '1'); }
    catch { /* Closing the guide must still work when storage is disabled. */ }
  }
}
