'use strict';

class SynthwaveScore {
  static STEP = 60 / 132 / 4;
  static STEPS_PER_BAR = 16;
  static CHORDS = [
    [38, [50, 53, 57, 60]],
    [34, [53, 57, 58, 62]],
    [41, [53, 55, 57, 60]],
    [36, [52, 55, 60, 62]],
  ];
  // Original four-bar hook: space between phrases leaves room for the road sounds.
  // Each entry is [sixteenth-note position, MIDI note, duration in steps].
  static MOTIFS = [
    [[0, 69, 2.6], [3, 72, 3.6], [8, 70, 2.6], [11, 65, 4.5]],
    [[0, 69, 2.6], [3, 72, 3.6], [8, 67, 6.5]],
    [[0, 69, 2.6], [3, 72, 3.6], [8, 70, 2.6], [11, 74, 4.5]],
    [[0, 67, 3.5], [4, 64, 3.5], [8, 65, 2.5], [11, 62, 4.5]],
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
    this.tracks.pad.gain.setTargetAtTime(.36 - .10 * drive, now, .24);
    this.tracks.bass.gain.setTargetAtTime(.72 + .20 * drive, now, .18);
    this.tracks.arp.gain.setTargetAtTime(.06 + .22 * drive, now, .18);
    this.tracks.lead.gain.setTargetAtTime((scenic ? .72 : .82) + .10 * drive, now, .12);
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
    const progression = this.scenic ? [0, 2, 1, 3] : [0, 1, 2, 3];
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
      const note = root + [0, 0, 12, 0, 0, 7, 0, 12][beat / 2];
      this.tone(this.tracks.bass, 'warm', note, time, length * 1.25, .17, .009);
      this.tone(this.tracks.bass, 'sine', note - 12, time, length * 1.45, .075, .012);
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
      this.tone(this.tracks.drums, 'sine', 31, time, .26, .54, .003, 155);
      this.tone(this.tracks.drums, 'sine', 31, time, .32, .12, .008, 68);
      this.percussion('highpass', 3300, time, .018, .10);
      // A fast dip followed by recovery makes each kick push through the synths.
      this.pump.gain.setValueAtTime(1, time);
      this.pump.gain.linearRampToValueAtTime(.42, time + .006);
      this.pump.gain.exponentialRampToValueAtTime(1, time + length * 1.6);
    }
    if (beat === 4 || beat === 12) {
      this.percussion('bandpass', 1900, time, .18, .34);
      this.percussion('highpass', 4200, time + .012, .075, .12);
      this.percussion('highpass', 4200, time + .027, .09, .10);
      this.tone(this.tracks.drums, 'triangle', 50, time, .12, .12, .003);
    }
    if (beat % 2 === 0) {
      const open = beat % 4 === 2;
      this.percussion('highpass', 6500, time, open ? .13 : .035, open ? .15 : .095);
    } else if (drive > .65 && (beat === 7 || beat === 15)) {
      this.percussion('highpass', 7200, time, .025, .07);
    }
    if (bar % 4 === 3 && (beat === 14 || beat === 15)) {
      this.percussion('bandpass', 2100, time, .075, beat === 15 ? .18 : .12);
    }
  }

  pad([, notes], time, duration) {
    for (const [index, note] of notes.entries()) {
      this.tone(this.tracks.pad, 'warm', note + 12, time, duration + .28, .035, .28, undefined, -5);
      this.tone(this.tracks.pad, index % 2 ? 'sine' : 'triangle', note + 12, time, duration + .36, .035, .32, undefined, 5);
    }
  }

  lead(note, time, duration) {
    this.tone(this.tracks.lead, 'sawtooth', note, time, duration + .13, .095, .025, undefined, -5, .65);
    this.tone(this.tracks.lead, 'triangle', note, time, duration + .18, .045, .045, undefined, 5, .60);
    // Explicit echo voices stop with the phrase on pause, without a lingering delay loop.
    for (const [steps, volume] of [[3, .018], [6, .007]]) {
      this.tone(this.tracks.lead, 'sine', note, time + SynthwaveScore.STEP * steps,
        duration * .75 + .12, volume, .045);
    }
  }

  tone(track, type, note, time, duration, volume, attack, sweep, detune = 0, sustain = 0) {
    const source = this.context.createOscillator();
    const pitch = 440 * 2 ** ((note - 69) / 12);
    if (type === 'warm') source.setPeriodicWave(this.warmWave);
    else source.type = type;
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
