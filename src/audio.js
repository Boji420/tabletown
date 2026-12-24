// All sound is synthesised, nothing to download.
let ac, master, eng, engG, wind, rainG, on = true;
const noise = () => { const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s; };
const filt = (t, f, q = .7) => { const n = ac.createBiquadFilter(); n.type = t; n.frequency.value = f; n.Q.value = q; return n; }, gain = v => { const g = ac.createGain(); g.gain.value = v; return g; };
export const snd = {
  start() { if (ac) { ac.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ac = new C(); master = gain(on ? .5 : 0); master.connect(ac.destination);
    engG = gain(0); const lp = filt('lowpass', 520); eng = [55, 110.7, 27.6].map((f, i) => { const o = ac.createOscillator(); o.type = i ? 'sawtooth' : 'square'; o.frequency.value = f; const g = gain([.25, .13, .3][i]); o.connect(g).connect(lp); o.start(); o.f = f; return o; }); lp.connect(engG).connect(master);
    wind = gain(0); noise().connect(filt('bandpass', 420, .5)).connect(wind).connect(master); rainG = gain(0); noise().connect(filt('highpass', 2600)).connect(rainG).connect(master); },
  toggle() { on = !on; if (master) master.gain.setTargetAtTime(on ? .5 : 0, ac.currentTime, .05); return on; },
  engine(v, sp = 1) { if (!ac) return; const t = ac.currentTime; engG.gain.setTargetAtTime(v * .16, t, .1); eng.forEach(o => o.frequency.setTargetAtTime(o.f * sp, t, .12)); },
  weather(r, w) { if (!ac) return; rainG.gain.setTargetAtTime(r * .07, ac.currentTime, .5); wind.gain.setTargetAtTime(Math.min(.12, w * .009), ac.currentTime, .5); },
  tone(fs, len = .3, type = 'sine', v = .2) { if (!ac) return; fs.forEach((f, i) => { const o = ac.createOscillator(), g = gain(0), t = ac.currentTime + i * .085; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(master); o.start(t); o.stop(t + len); }); },
  burst(f = 300, len = .5, v = .5) { if (!ac) return; const n = noise(), g = gain(v), t = ac.currentTime; g.gain.exponentialRampToValueAtTime(.001, t + len); n.connect(filt('lowpass', f)).connect(g).connect(master); n.stop(t + len); },
};
