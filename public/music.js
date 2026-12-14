export class WorkshopMusic {
  constructor() {
    this.context = null;
    this.interval = null;
    this.note = 0;
    this.progress = 0;
    this.seconds = 0;
  }

  tone(frequency) {
    if (!this.context || this.context.state !== "running") return;
    const oscillator = this.context.createOscillator();
    const volume = this.context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    volume.gain.setValueAtTime(0.035, this.context.currentTime);
    volume.gain.exponentialRampToValueAtTime(
      0.001,
      this.context.currentTime + 0.45,
    );
    oscillator.connect(volume);
    volume.connect(this.context.destination);
    oscillator.start();
    oscillator.stop(this.context.currentTime + 0.5);
  }

  async start() {
    this.context = new AudioContext();
    await this.context.resume();
    this.note = 0;
    this.tick();
  }

  tick() {
    const notes = [
      523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 783.99, 523.25,
    ];
    this.tone(notes[this.note++ % notes.length]);
    this.interval = setTimeout(
      () => this.tick(),
      this.progress > 0.7 ? 450 : 550,
    );
  }

  victory() {
    this.tone(523.25);
  }

  async stop() {
    clearTimeout(this.interval);
    if (this.context) await this.context.close();
    this.context = null;
  }
}
