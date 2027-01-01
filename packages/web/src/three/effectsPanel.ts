import { effects, enabled, names, readEffects, setEffect } from './graphics';

export class EffectsPanel {
  readonly panel = document.createElement('section');
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(
    private opener: HTMLButtonElement,
    changed: () => void
  ) {
    readEffects();
    const { panel } = this;
    panel.hidden = true;
    panel.id = 'photo-effects';
    panel.setAttribute('aria-label', 'Graphics settings');
    opener.setAttribute('aria-controls', panel.id);
    opener.setAttribute('aria-expanded', 'false');
    opener.setAttribute('aria-keyshortcuts', 'G');
    opener.title = 'Effects (G)';
    panel.innerHTML = `
      <div><strong>Effects</strong><button type="button" class="all-effects"></button></div>
      <div class="switches">${names
        .map(
          (k) =>
            `<button type="button" role="switch" data-effect="${k}" title="${effects[k][1]}">${effects[k][0]}</button>`
        )
        .join('')}</div>
      <small></small>`;
    panel.querySelector<HTMLButtonElement>('.all-effects')!.onclick = () => {
      setEffect('all', !this.allOn());
      this.sync();
      changed();
    };
    for (const key of names) {
      this.button(key).onclick = () => {
        setEffect(key, !enabled(key));
        this.sync();
        changed();
      };
    }
    this.reduced.addEventListener('change', () => this.sync());
    this.sync();
  }

  private allOn() {
    return names.every((key) => enabled(key) || (key === 'motion' && this.reduced.matches));
  }
  private button(key: string) {
    return this.panel.querySelector<HTMLButtonElement>(`[data-effect="${key}"]`)!;
  }
  private sync() {
    for (const key of names) {
      const b = this.button(key);
      b.disabled = this.reduced.matches && key === 'motion';
      b.setAttribute('aria-checked', String(!b.disabled && enabled(key)));
      b.title = b.disabled ? 'Disabled by reduced motion' : effects[key][1];
    }
    this.panel.querySelector('.all-effects')!.textContent = this.allOn() ? 'Turn all off' : 'Turn all on';
    this.panel.querySelector('small')!.textContent = this.reduced.matches
      ? 'Reduced motion keeps blur off'
      : 'Applies in both towns';
  }
  toggle() {
    if (this.open) return this.hide();
    this.panel.hidden = false;
    this.opener.setAttribute('aria-expanded', 'true');
    this.panel.scrollTop = 0;
    this.panel.querySelector<HTMLButtonElement>('.all-effects')!.focus({ preventScroll: true });
  }
  get open() {
    return !this.panel.hidden;
  }
  hide() {
    if (!this.open) return;
    if (this.panel.contains(document.activeElement)) this.opener.focus({ preventScroll: true });
    this.panel.hidden = true;
    this.opener.setAttribute('aria-expanded', 'false');
  }
}
