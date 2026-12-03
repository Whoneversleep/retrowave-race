'use strict';

class SynthwaveScore {
  static STEP = 60 / 132 / 4;
  static STEPS_PER_BAR = 16;
  static CHORDS = [
    [38, [50, 53, 57, 62]],
    [34, [46, 50, 53, 58]],
    [41, [53, 57, 60, 65]],
    [36, [48, 52, 55, 60]],
  ];
  // Original minor-key ostinato: compact phrases built around D natural minor.
  // Each entry is [sixteenth-note position, MIDI note, duration in steps].
  static MOTIFS = [
    [[0, 62, 3.2], [4, 65, 2.2], [8, 69, 3.2], [12, 65, 2.2]],
    [[0, 62, 3.2], [4, 65, 2.2], [8, 70, 3.2], [12, 69, 2.2]],
    [[0, 62, 3.2], [4, 65, 2.2], [8, 69, 3.2], [12, 65, 2.2]],
    [[0, 60, 3.2], [4, 62, 2.2], [8, 65, 3.2], [12, 62, 2.2]],
  ];

  constructor(context) {
    this.context = context;
    this.output = context.createGain();
    this.output.gain.value = 0;
    this.filter = context.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 1050;
    this.filter.Q.value = .45;
    this.pump = context.createGain();
    this.pump.gain.value = 1;
    this.filter.connect(this.pump).connect(this.output).connect(context.destination);
    // Keep the main theme audible even when the backing closes its filter at low speed.
    this.melodyFilter = context.createBiquadFilter();
    this.melodyFilter.type = 'lowpass';
    this.melodyFilter.frequency.value = 2400;
    this.melodyFilter.Q.value = .55;
    this.melodyFilter.connect(this.pump);
    this.warmWave = context.createPeriodicWave(new Float32Array(7),
      new Float32Array([0, 1, .36, .19, .10, .055, .025]));
    this.tracks = Object.fromEntries(['pad', 'bass', 'arp', 'lead', 'drums'].map((name) => {
      const gain = context.createGain();
      gain.gain.value = 0;
      // Drums bypass the moving low-pass so the beat stays crisp at any speed.
      gain.connect(name === 'drums' ? this.output : name === 'lead' ? this.melodyFilter : this.filter);
      return [name, gain];
    }));
    this.noise = context.createBuffer(1, Math.ceil(.22 * context.sampleRate), context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.samples = Object.fromEntries(Object.entries({ kick: .28, snare: .20, hat: .09, crash: .48 }).map(([name, duration]) => {
      const buffer = context.createBuffer(1, Math.ceil(duration * context.sampleRate), context.sampleRate);
      const data = buffer.getChannelData(0);
      let noiseState = 0x6d2b79f5;
      const sampleHold = Math.max(1, Math.round(context.sampleRate / 22050));
      for (let i = 0; i < data.length; i += sampleHold) {
        const t = i / context.sampleRate;
        noiseState = Math.imul(noiseState ^ (noiseState >>> 15), noiseState | 1);
        noiseState ^= noiseState + Math.imul(noiseState ^ (noiseState >>> 7), noiseState | 61);
        const noise = ((noiseState ^ (noiseState >>> 14)) >>> 0) / 2147483648 - 1;
        let value;
        if (name === 'kick') {
          const pitch = 42 + 110 * Math.exp(-t * 35);
          value = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * 16);
        } else if (name === 'snare') {
          value = (noise * .74 + Math.sin(2 * Math.PI * 185 * t) * .26) * Math.exp(-t * 23);
        } else if (name === 'hat') {
          value = (noise * .65 + (i % 2 ? 1 : -1) * .35) * Math.exp(-t * 48);
        } else {
          value = (noise * .72 + Math.sin(2 * Math.PI * (420 - t * 470) * t) * .28) * Math.exp(-t * 8);
        }
        const quantized = Math.round(value * 127) / 127;
        for (let hold = 0; hold < sampleHold && i + hold < data.length; hold++) data[i + hold] = quantized;
      }
      return [name, buffer];
    }));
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
    this.pump.gain.cancelScheduledValues(now);
    this.pump.gain.setValueAtTime(1, now);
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
    this.output.gain.setTargetAtTime(collision ? .16 : ducked ? .20 : .36, now, collision || ducked ? .024 : .16);
    this.filter.frequency.setTargetAtTime(collision ? 480 : 1050 + 4200 * drive - night * 350, now, .13);
    this.melodyFilter.frequency.setTargetAtTime(collision ? 650 : 2400 + 1600 * drive - night * 250, now, .15);
    this.tracks.pad.gain.setTargetAtTime(.43 - .12 * drive, now, .24);
    this.tracks.bass.gain.setTargetAtTime(.72 + .20 * drive, now, .18);
    this.tracks.arp.gain.setTargetAtTime(.06 + .22 * drive, now, .18);
    this.tracks.lead.gain.setTargetAtTime((scenic ? .80 : .92) + .08 * drive, now, .12);
    this.tracks.drums.gain.setTargetAtTime(.90 + .20 * rhythm, now, .10);

    if (this.nextTime === null) {
      this.nextTime = now + .025;
      const chordSteps = SynthwaveScore.STEPS_PER_BAR * 2;
      const position = this.step % chordSteps;
      if (position) this.pad(this.chord(), this.nextTime, (chordSteps - position) * SynthwaveScore.STEP);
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
    const bar = Math.floor(this.step / (SynthwaveScore.STEPS_PER_BAR * 2));
    const progression = this.scenic ? [0, 3, 1, 2] : [0, 1, 2, 3];
    return SynthwaveScore.CHORDS[progression[(bar + this.seed) % progression.length]];
  }

  schedule(time, drive, scenic) {
    const beat = this.step % SynthwaveScore.STEPS_PER_BAR;
    const length = SynthwaveScore.STEP;
    if (beat === 0) this.scenic = scenic;
    const chord = this.chord();
    const [root, notes] = chord;
    const bar = Math.floor(this.step / SynthwaveScore.STEPS_PER_BAR);
    if (beat === 0 && bar % 2 === 0) this.pad(chord, time, length * SynthwaveScore.STEPS_PER_BAR * 2);

    if (beat % 2 === 0) {
      const note = root + [0, 0, 0, 7, 0, 0, 12, 7][beat / 2];
      this.fmTone(this.tracks.bass, note, time, length * .92, .20, .72, .018, 1.01);
    }

    const motif = SynthwaveScore.MOTIFS[bar % SynthwaveScore.MOTIFS.length];
    for (const [position, pitch, duration] of motif) {
      if (beat !== position) continue;
      const note = pitch - (this.scenic ? 12 : 0);
      this.lead(note, time, duration * length);
    }
    const arp = bar % 2 ? [2, 3, 1, 2, 0, 2, 3, 1] : [0, 2, 1, 3, 1, 2, 3, 2];
    if (drive > .55 && (beat % 4 === 2 || (drive > .85 && beat % 2 === 0))) {
      const note = notes[arp[Math.floor(beat / 2)]] + (this.scenic ? 12 : 24);
      this.tone(this.tracks.arp, 'triangle', note, time, length * 1.4, .085, .012);
    }

    if (beat % 4 === 0 || (drive > .65 && bar % 4 === 3 && beat === 14)) {
      this.sample('kick', time, .90);
      // A fast dip followed by recovery makes each kick push through the synths.
      this.pump.gain.setValueAtTime(1, time);
      this.pump.gain.linearRampToValueAtTime(.42, time + .006);
      this.pump.gain.exponentialRampToValueAtTime(1, time + length * 1.6);
    }
    if (beat % 4 === 2) {
      this.sample('snare', time, .55);
      this.sample('snare', time + .016, .16, 1.18);
    }
    if (beat % 2 === 0) {
      const open = beat % 4 === 2;
      this.sample('hat', time, open ? .33 : .20);
    } else if (drive > .65 && (beat === 7 || beat === 15)) {
      this.sample('hat', time, .16, 1.2);
    }
    if (bar % 4 === 3 && (beat === 14 || beat === 15)) {
      this.sample('snare', time, beat === 15 ? .27 : .18, 1.35);
    }
    if (bar % 4 === 3 && beat === 15) this.sample('crash', time, .30);
  }

  pad([, notes], time, duration) {
    for (const [index, note] of notes.entries()) {
      this.tone(this.tracks.pad, index % 2 ? 'sine' : 'triangle', note + 12, time, duration + .36, .035, .32, undefined, 5);
    }
  }

  lead(note, time, duration) {
    this.fmTone(this.tracks.lead, note, time, duration + .13, .13, 1.05, .055, 1.003);
    this.fmTone(this.tracks.lead, note, time, duration + .18, .04, .45, .07, 1.006);
    // Explicit echo voices stop with the phrase on pause, without a lingering delay loop.
    for (const [steps, volume] of [[3, .018], [6, .007]]) {
      this.tone(this.tracks.lead, 'sine', note, time + SynthwaveScore.STEP * steps,
        duration * .75 + .12, volume, .045);
    }
  }

  fmTone(track, note, time, duration, volume, modulation, attack, ratio = 2) {
    const pitch = 440 * 2 ** ((note - 69) / 12);
    const carrier = this.context.createOscillator();
    const modulator = this.context.createOscillator();
    const modDepth = this.context.createGain();
    const envelope = this.context.createGain();
    carrier.type = 'sine';
    modulator.type = 'sine';
    carrier.frequency.setValueAtTime(pitch, time);
    modulator.frequency.setValueAtTime(pitch * ratio, time);
    modDepth.gain.setValueAtTime(pitch * modulation, time);
    modDepth.gain.exponentialRampToValueAtTime(Math.max(1, pitch * modulation * .08), time + Math.min(.18, duration * .6));
    modulator.connect(modDepth).connect(carrier.frequency);
    envelope.gain.setValueAtTime(.0001, time);
    envelope.gain.linearRampToValueAtTime(volume, time + attack);
    envelope.gain.exponentialRampToValueAtTime(.0001, time + duration);
    carrier.connect(envelope).connect(track);
    carrier.onended = () => {
      carrier.disconnect();
      modulator.disconnect();
      modDepth.disconnect();
      envelope.disconnect();
      this.voices.delete(carrier);
      this.voices.delete(modulator);
    };
    this.voices.add(carrier);
    this.voices.add(modulator);
    modulator.start(time);
    carrier.start(time);
    modulator.stop(time + duration + .005);
    carrier.stop(time + duration + .005);
  }

  sample(name, time, volume, rate = 1) {
    const source = this.context.createBufferSource();
    const envelope = this.context.createGain();
    source.buffer = this.samples[name];
    source.playbackRate.setValueAtTime(rate, time);
    envelope.gain.setValueAtTime(volume, time);
    envelope.gain.exponentialRampToValueAtTime(.0001, time + source.buffer.duration / rate);
    source.connect(envelope).connect(this.tracks.drums);
    source.onended = () => {
      source.disconnect();
      envelope.disconnect();
      this.voices.delete(source);
    };
    this.voices.add(source);
    source.start(time);
  }

  tone(track, type, note, time, duration, volume, attack, sweep, detune = 0, sustain = 0) {
    const source = this.context.createOscillator();
    const pitch = 440 * 2 ** ((note - 69) / 12);
    source.type = type;
    source.detune.value = detune;
    source.frequency.setValueAtTime(sweep ?? pitch, time);
    if (sweep) source.frequency.exponentialRampToValueAtTime(pitch, time + .09);
    this.play(source, track, time, duration, volume, attack, undefined, sustain);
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

  play(source, track, time, duration, volume, attack, release, sustain = 0) {
    const envelope = this.context.createGain();
    envelope.gain.setValueAtTime(.0001, time);
    envelope.gain.linearRampToValueAtTime(volume, time + attack);
    if (sustain) envelope.gain.linearRampToValueAtTime(volume * .82, time + attack + (duration - attack) * sustain);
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
