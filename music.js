'use strict';

class SynthwaveScore {
  static STEP = 60 / 108 / 4;
  static STEPS_PER_BAR = 16;
  static CHORDS = [
    [38, [50, 53, 57, 60]],
    [34, [53, 57, 58, 62]],
    [41, [53, 55, 57, 60]],
    [36, [52, 55, 60, 62]],
  ];

  constructor(context) {
    this.context = context;
    this.output = context.createGain();
    this.output.gain.value = 0;
    this.filter = context.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 1050;
    this.filter.Q.value = .45;
    this.filter.connect(this.output).connect(context.destination);
    this.tracks = Object.fromEntries(['pad', 'bass', 'arp', 'drums'].map((name) => {
      const gain = context.createGain();
      gain.gain.value = 0;
      gain.connect(this.filter);
      return [name, gain];
    }));
    this.noise = context.createBuffer(1, Math.ceil(.22 * context.sampleRate), context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.voices = new Set();
    this.nextTime = null;
    this.reset();
  }

  reset(seed = 0) {
    this.pause();
    this.step = 0;
    const chordCount = SynthwaveScore.CHORDS.length;
    this.seed = ((seed % chordCount) + chordCount) % chordCount;
    this.scenic = false;
    this.duckUntil = 0;
  }

  pause() {
    if (this.nextTime === null) return;
    const now = this.context.currentTime;
    if (this.nextTime - SynthwaveScore.STEP > now) this.step = Math.max(0, this.step - 1);
    this.output.gain.setTargetAtTime(0, now, .014);
    for (const voice of this.voices) voice.stop(now + .055);
    this.voices.clear();
    this.nextTime = null;
  }

  duck() {
    this.duckUntil = this.context.currentTime + .32;
  }

  update({ active, speed, gas, offroad, collision, scenic, night }) {
    if (!active || this.context.state !== 'running') {
      this.pause();
      return;
    }
    const now = this.context.currentTime;
    const drive = speed * (gas ? 1 : .48) * (offroad ? .7 : 1);
    const rhythm = Math.min(1, drive * 1.35);
    const ducked = now < this.duckUntil;
    this.output.gain.setTargetAtTime(collision ? .16 : ducked ? .20 : .32, now, collision || ducked ? .024 : .16);
    this.filter.frequency.setTargetAtTime(collision ? 480 : 1050 + 4200 * drive - night * 350, now, .13);
    this.tracks.pad.gain.setTargetAtTime(.72 - .20 * drive, now, .24);
    this.tracks.bass.gain.setTargetAtTime(.45 + .37 * drive, now, .18);
    this.tracks.arp.gain.setTargetAtTime(.18 + .54 * drive, now, .18);
    this.tracks.drums.gain.setTargetAtTime(rhythm, now, .15);

    if (this.nextTime === null) {
      this.nextTime = now + .025;
      const position = this.step % SynthwaveScore.STEPS_PER_BAR;
      if (position) this.pad(this.chord(), this.nextTime, (SynthwaveScore.STEPS_PER_BAR - position) * SynthwaveScore.STEP);
    }
    // Resume on a fresh audio clock grid after a stalled frame.
    if (this.nextTime < now) this.nextTime = now + .015;
    while (this.nextTime < now + .11) {
      this.schedule(this.nextTime, drive, scenic);
      this.nextTime += SynthwaveScore.STEP;
      this.step++;
    }
  }

  chord() {
    const bar = Math.floor(this.step / SynthwaveScore.STEPS_PER_BAR);
    const progression = this.scenic ? [0, 2, 1, 3] : [0, 1, 2, 3];
    return SynthwaveScore.CHORDS[progression[(bar + this.seed) % progression.length]];
  }

  schedule(time, drive, scenic) {
    const beat = this.step % SynthwaveScore.STEPS_PER_BAR;
    const length = SynthwaveScore.STEP;
    if (beat === 0) this.scenic = scenic;
    const chord = this.chord();
    const [root, notes] = chord;
    if (beat === 0) this.pad(chord, time, length * SynthwaveScore.STEPS_PER_BAR);

    if (beat % 4 === 0 || (drive > .37 && beat % 4 === 2)) {
      const note = beat === 10 || beat === 12 ? root + 12 : root;
      this.tone(this.tracks.bass, 'triangle', note, time, length * 1.85, .17, .018);
      this.tone(this.tracks.bass, 'sine', note - 12, time, length * 1.7, .055, .02);
    }

    const bar = Math.floor(this.step / SynthwaveScore.STEPS_PER_BAR);
    const arp = bar % 2 ? [2, 3, 1, 2, 0, 2, 3, 1] : [0, 2, 1, 3, 1, 2, 3, 2];
    if (beat % 4 === 2 || (drive > .25 && beat % 2 === 0) || (drive > .72 && beat % 4 === 3)) {
      const note = notes[arp[Math.floor(beat / 2)]] + (this.scenic ? 12 : 24);
      this.tone(this.tracks.arp, 'triangle', note, time, length * 1.4, .085, .012);
    }

    if (beat === 0 || beat === 8 || (drive > .66 && beat === 14)) {
      this.tone(this.tracks.drums, 'sine', 46, time, .21, .24, .007, 112);
    }
    if (beat === 4 || beat === 12) {
      this.percussion('bandpass', 1650, time, .17, .19);
      this.tone(this.tracks.drums, 'triangle', 52, time, .10, .07, .006);
    }
    if (beat % 4 === 2 || (drive > .63 && beat % 2 === 0)) {
      this.percussion('highpass', 6500, time, .042, beat % 4 === 2 ? .15 : .065);
    }
  }

  pad([, notes], time, duration) {
    for (const [index, note] of notes.entries()) {
      this.tone(this.tracks.pad, index % 2 ? 'sine' : 'triangle', note + 12, time, duration + .20, .068, .19);
    }
  }

  tone(track, type, note, time, duration, volume, attack, sweep) {
    const source = this.context.createOscillator();
    const pitch = 440 * 2 ** ((note - 69) / 12);
    source.type = type;
    source.frequency.setValueAtTime(sweep ?? pitch, time);
    if (sweep) source.frequency.exponentialRampToValueAtTime(pitch, time + .09);
    this.play(source, track, time, duration, volume, attack);
  }

  percussion(type, frequency, time, duration, volume) {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.connect(this.tracks.drums);
    this.play(source, filter, time, duration, volume, .005, () => filter.disconnect());
  }

  play(source, track, time, duration, volume, attack, release) {
    const envelope = this.context.createGain();
    envelope.gain.setValueAtTime(.0001, time);
    envelope.gain.linearRampToValueAtTime(volume, time + attack);
    envelope.gain.exponentialRampToValueAtTime(.0001, time + duration);
    source.connect(envelope).connect(track);
    source.onended = () => {
      source.disconnect();
      envelope.disconnect();
      release?.();
      this.voices.delete(source);
    };
    this.voices.add(source);
    source.start(time);
    source.stop(time + duration + .005);
  }
}
