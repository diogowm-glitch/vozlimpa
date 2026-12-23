// Voz Limpa — motor de limpeza de voz (mesmo processo da página principal).
// Usado pela página Spot ao vivo. Tudo roda no aparelho.
(function () {
  const RNN_URL = 'https://cdn.jsdelivr.net/npm/@shiguredo/rnnoise-wasm@2025.1.5/dist/rnnoise.js';
  const LAME_URL = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js';
  const SR = 48000, FR = 480;
  let rnnLib = null;
  const sleep = () => new Promise(r => setTimeout(r, 0));

  async function render(data, chain) {
    const c = new OfflineAudioContext(1, data.length, SR), b = c.createBuffer(1, data.length, SR);
    b.copyToChannel(data, 0);
    const s = c.createBufferSource(); s.buffer = b;
    chain(c, s).connect(c.destination); s.start();
    return (await c.startRendering()).getChannelData(0).slice();
  }

  // RMS em dB só dos blocos com fala (portão de -50 dB e relativo -10 dB)
  function speechRms(d) {
    const B = SR * 0.4 | 0, e = [];
    for (let o = 0; o + B <= d.length; o += B / 2 | 0) { let s = 0; for (let i = o; i < o + B; i++) s += d[i] * d[i]; const db = 10 * Math.log10(s / B + 1e-12); if (db > -50) e.push(s / B) }
    if (!e.length) return 0;
    let m = e.reduce((a, b) => a + b, 0) / e.length; const thr = m * 0.1;
    const f = e.filter(v => v > thr); m = f.reduce((a, b) => a + b, 0) / f.length;
    return 10 * Math.log10(m + 1e-12);
  }

  // limitador com antecipação de 5 ms
  function limit(d, ceil) {
    const n = d.length, L = SR * 0.005 | 0, need = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); need[i] = a > ceil ? ceil / a : 1 }
    const q = new Int32Array(n); let h = 0, t = 0, g = 1; const rel = 1 / (SR * 0.08);
    const out = new Float32Array(n);
    for (let i = 0; i < n + L; i++) {
      if (i < n) { while (t > h && need[q[t - 1]] >= need[i]) t--; q[t++] = i }
      const j = i - L; if (j < 0) continue;
      while (q[h] < j - L) h++;
      const m = need[q[h]];
      g = m < g ? m : Math.min(m, g + rel);
      out[j] = d[j] * g;
    }
    d.set(out);
  }

  // Limpa a voz: graves, IA (RNNoise), silêncios, equalização, compressão e volume.
  async function limparVoz(orig, { clean = 0.85, bright = 0.5, target = -16, prog = () => {} } = {}) {
    if (!rnnLib) { prog('Carregando a IA (só na primeira vez)…', 0.02); rnnLib = await (await import(RNN_URL)).Rnnoise.load(); }
    prog('Cortando graves…', 0.05);
    const x = await render(orig, (c, s) => { const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 75; h.Q.value = .7; s.connect(h); return h });
    { const r0 = speechRms(x); const g0 = r0 < 0 ? Math.min(31.6, Math.pow(10, (-23 - r0) / 20)) : 1; for (let i = 0; i < x.length; i++) x[i] = Math.max(-1, Math.min(1, x[i] * g0)); }

    const st = rnnLib.createDenoiseState(), n = x.length, nf = Math.ceil(n / FR) + 1;
    const wet = new Float32Array(nf * FR), vad = new Float32Array(nf), fr = new Float32Array(FR);
    for (let f = 0; f < nf; f++) {
      const o = f * FR;
      for (let i = 0; i < FR; i++) { const k = o + i; fr[i] = k < n ? x[k] * 32768 : 0 }
      vad[f] = st.processFrame(fr);
      for (let i = 0; i < FR; i++) wet[o + i] = fr[i] / 32768;
      if (f % 400 === 0) { prog('IA removendo o ruído… ' + Math.round(f / nf * 100) + '%', 0.08 + 0.5 * f / nf); await sleep() }
    }
    st.destroy();
    const y = new Float32Array(n);
    const keep = 0.06 + 0.24 * (1 - clean);
    for (let i = 0; i < n; i++) y[i] = wet[i + FR] * (1 - keep) + x[i] * keep;

    prog('Limpando os silêncios…', 0.6); await sleep();
    const depth = Math.pow(10, -(15 * clean) / 20), HOLD = 25, LOOK = 6;
    let g = 1, hold = 0;
    const att = 1 - Math.exp(-1 / (SR * 0.01)), rel = 1 - Math.exp(-1 / (SR * 0.25));
    for (let f = 0; f < nf - 1; f++) {
      let v = 0; for (let k = 1; k <= LOOK; k++) v = Math.max(v, vad[Math.min(nf - 1, f + k)]);
      if (v > 0.5) hold = HOLD; else if (hold > 0) hold--;
      const tgt = hold > 0 ? 1 : v < 0.15 ? depth : depth + (1 - depth) * Math.min(1, (v - 0.15) / 0.35);
      const o = f * FR;
      for (let i = 0; i < FR && o + i < n; i++) { g += (tgt - g) * (tgt > g ? att : rel); y[o + i] *= g }
    }

    let r = speechRms(y); const pre = r < 0 ? Math.pow(10, (-20 - r) / 20) : 1;
    for (let i = 0; i < n; i++) y[i] *= pre;

    prog('Equalizando e comprimindo…', 0.66); await sleep();
    const z = await render(y, (c, s) => {
      const mud = c.createBiquadFilter(); mud.type = 'peaking'; mud.frequency.value = 250; mud.Q.value = 1; mud.gain.value = -2.5;
      const box = c.createBiquadFilter(); box.type = 'peaking'; box.frequency.value = 600; box.Q.value = 1.4; box.gain.value = -1.2;
      const pr = c.createBiquadFilter(); pr.type = 'peaking'; pr.frequency.value = 3200; pr.Q.value = .8; pr.gain.value = 1 + 5 * bright;
      const air = c.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 9000; air.gain.value = 4 * bright;
      const ds = c.createBiquadFilter(); ds.type = 'peaking'; ds.frequency.value = 7000; ds.Q.value = 3; ds.gain.value = -1.5 - 2 * bright;
      const cp = c.createDynamicsCompressor(); cp.threshold.value = -28; cp.knee.value = 8; cp.ratio.value = 3.2; cp.attack.value = .006; cp.release.value = .18;
      s.connect(mud); mud.connect(box); box.connect(pr); pr.connect(air); air.connect(ds); ds.connect(cp); return cp;
    });

    r = speechRms(z); const lg = r < 0 ? Math.pow(10, (target - r) / 20) : 1;
    for (let i = 0; i < n; i++) z[i] *= lg;
    return z;
  }

  function loadScript(u) { return new Promise((ok, no) => { if (window.lamejs) return ok(); const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s) }) }
  async function toMp3(d, prog = () => {}) {
    await loadScript(LAME_URL);
    const enc = new lamejs.Mp3Encoder(1, SR, 192), n = d.length, B = 1152 * 20, parts = [];
    const pcm = new Int16Array(B);
    for (let o = 0; o < n; o += B) {
      const len = Math.min(B, n - o);
      for (let i = 0; i < len; i++) { const v = Math.max(-1, Math.min(1, d[o + i])); pcm[i] = v < 0 ? v * 32768 : v * 32767 }
      const out = enc.encodeBuffer(len === B ? pcm : pcm.subarray(0, len)); if (out.length) parts.push(new Uint8Array(out));
      if ((o / B) % 25 === 0) { prog(o / n); await sleep() }
    }
    const e = enc.flush(); if (e.length) parts.push(new Uint8Array(e));
    return new Blob(parts, { type: 'audio/mpeg' });
  }

  function wav(d) {
    const n = d.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, d[i])); v.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true) }
    return new Blob([b], { type: 'audio/wav' });
  }

  window.VL_MOTOR = { SR, limparVoz, speechRms, limit, toMp3, wav, render };
})();
