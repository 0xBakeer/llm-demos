// ui.js — binds the corner dock DOM to app actions and reflects state.

export class UI {
  constructor(app) {
    this.app = app;
    this.dock = document.getElementById('dock');

    this.presetButtons = [...document.querySelectorAll('#presets .pill')];
    this.themeButtons = [...document.querySelectorAll('#themes .pill')];
    this.modeButtons = [...document.querySelectorAll('#modes .pill')];

    this.btnTrigger = document.getElementById('btn-trigger');
    this.btnBullet = document.getElementById('btn-bullet');
    this.btnRebuild = document.getElementById('btn-rebuild');
    this.btnShock = document.getElementById('btn-shock');
    this.btnCine = document.getElementById('btn-cine');
    this.btnSound = document.getElementById('btn-sound');
    this.btnHide = document.getElementById('btn-hide');
    this.btnCollapse = document.getElementById('btn-collapse');
    this.showUiBtn = document.getElementById('show-ui');
    this.grav = document.getElementById('grav');
    this.gravVal = document.getElementById('grav-val');
    this.spacing = document.getElementById('spacing');
    this.spacingVal = document.getElementById('spacing-val');

    this.presetButtons.forEach((b) => b.addEventListener('click', () => {
      this.app.setPreset(parseInt(b.dataset.preset, 10));
    }));
    this.themeButtons.forEach((b) => b.addEventListener('click', () => {
      this.app.setTheme(parseInt(b.dataset.theme, 10));
    }));
    this.modeButtons.forEach((b) => b.addEventListener('click', () => {
      this.app.setMode(b.dataset.mode);
    }));

    this.btnTrigger.addEventListener('click', () => this.app.trigger());
    this.btnBullet.addEventListener('click', () => this.app.toggleBullet());
    this.btnRebuild.addEventListener('click', () => this.app.rebuild());
    this.btnShock.addEventListener('click', () => this.app.shockwave());
    this.btnCine.addEventListener('click', () => this.app.toggleCine());
    this.btnSound.addEventListener('click', () => this.app.toggleSound());
    this.btnHide.addEventListener('click', () => this.hideUI());
    this.showUiBtn.addEventListener('click', () => this.showUI());
    this.btnCollapse.addEventListener('click', () => this.dock.classList.toggle('collapsed'));

    this.grav.addEventListener('input', () => {
      const v = parseFloat(this.grav.value);
      this.gravVal.textContent = v.toFixed(0);
      this.app.setGravity(v);
    });
    this.spacing.addEventListener('input', () => {
      const v = parseFloat(this.spacing.value);
      this.spacingVal.textContent = v.toFixed(2);
    });
    this.spacing.addEventListener('change', () => {
      this.app.setSpacing(parseFloat(this.spacing.value));
    });

    this.gravVal.textContent = parseFloat(this.grav.value).toFixed(0);
    this.spacingVal.textContent = parseFloat(this.spacing.value).toFixed(2);
  }

  setPreset(i) {
    this.presetButtons.forEach((b) => b.classList.toggle('active', parseInt(b.dataset.preset, 10) === i));
  }

  setTheme(i) {
    this.themeButtons.forEach((b) => b.classList.toggle('active', parseInt(b.dataset.theme, 10) === i));
  }

  setMode(m) {
    this.modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
  }

  setBullet(on) { this.btnBullet.classList.toggle('toggle-on', on); }
  setCine(on) { this.btnCine.classList.toggle('toggle-on', on); }

  setSound(on) { this.btnSound.textContent = on ? 'Sound: On' : 'Sound: Off'; }

  hideUI() { document.body.classList.add('ui-hidden'); }
  showUI() { document.body.classList.remove('ui-hidden'); }
  toggleUI() { document.body.classList.toggle('ui-hidden'); }
}
