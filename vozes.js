// Voz Limpa — vozes (narração) e transcrição, tudo no aparelho.
// Narração: Kokoro (melhor qualidade) e Piper (rápido, bom no celular).
// Transcrição: Whisper. Os modelos são baixados na primeira vez e ficam guardados.

const KOKORO_URL = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm';
const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm';
const ORT_URL = 'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/ort.min.js';
const ORT_WASM = 'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/';
const PHON_BASE = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const PIPER_HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';

export const VOZES = [
  { id: 'faber', nome: 'Faber', grupo: 'Português do Brasil', desc: 'masculina · a mais precisa, rápida até no celular', motor: 'piper', lang: 'pt-br', path: 'pt/pt_BR/faber/medium/pt_BR-faber-medium' },
  { id: 'pf_dora', nome: 'Dora', grupo: 'Português do Brasil', desc: 'feminina · mais expressiva, pode errar algumas palavras', motor: 'kokoro', lang: 'pt-br' },
  { id: 'pm_alex', nome: 'Alex', grupo: 'Português do Brasil', desc: 'masculina · mais expressiva, pode errar algumas palavras', motor: 'kokoro', lang: 'pt-br' },
  { id: 'pm_santa', nome: 'Santa', grupo: 'Português do Brasil', desc: 'masculina grave · pode errar algumas palavras', motor: 'kokoro', lang: 'pt-br' },
  { id: 'edresson', nome: 'Edresson', grupo: 'Português do Brasil', desc: 'masculina · bem leve, qualidade simples', motor: 'piper', lang: 'pt-br', path: 'pt/pt_BR/edresson/low/pt_BR-edresson-low' },
  { id: 'af_heart', nome: 'Heart', grupo: 'Inglês', desc: 'feminina', motor: 'kokoro', lang: 'en-us' },
  { id: 'am_michael', nome: 'Michael', grupo: 'Inglês', desc: 'masculina', motor: 'kokoro', lang: 'en-us' },
  { id: 'ef_dora', nome: 'Dora', grupo: 'Espanhol', desc: 'feminina', motor: 'kokoro', lang: 'es' },
  { id: 'em_alex', nome: 'Alex', grupo: 'Espanhol', desc: 'masculina', motor: 'kokoro', lang: 'es' },
  { id: 'ff_siwis', nome: 'Siwis', grupo: 'Francês', desc: 'feminina', motor: 'kokoro', lang: 'fr-fr' },
  { id: 'if_sara', nome: 'Sara', grupo: 'Italiano', desc: 'feminina', motor: 'kokoro', lang: 'it' },
  { id: 'im_nicola', nome: 'Nicola', grupo: 'Italiano', desc: 'masculina', motor: 'kokoro', lang: 'it' },
];
export const voz = id => VOZES.find(v => v.id === id) || VOZES[0];
const pausa = () => new Promise(r => setTimeout(r, 0));

// ---------- divisão do texto em frases (com marcações) ----------
// [pausa 2s] insere silêncio; [devagar], [rápido] e [normal] mudam a velocidade dali em diante
const TAG = /\[\s*(pausa\s*(\d+(?:[.,]\d+)?)\s*s?|devagar|lento|r[aá]pido|normal)\s*\]/gi;
export function frases(texto) {
  const out = []; let vel = 1, pausa = 0, novoPar = true;
  const pedacos = texto.replace(/\r/g, '').split(TAG);
  // split com grupos devolve: texto, tagInteira, número, texto, ...
  for (let k = 0; k < pedacos.length; k += 3) {
    const trecho = pedacos[k] || '';
    const pars = trecho.split(/\n\s*\n+/);
    pars.forEach((par, pi) => {
      if (pi > 0) novoPar = true;
      const p = par.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
      if (!p) return;
      for (let f of p.match(/[^.!?…]+(?:[.!?…]+["”’)»]*|$)/g) || [p]) {
        f = f.trim(); if (!f || !/[\p{L}\p{N}]/u.test(f)) continue;
        while (f.length > 320) {
          let c = f.lastIndexOf(',', 300); if (c < 120) c = f.lastIndexOf(' ', 300); if (c < 60) c = 300;
          out.push({ t: f.slice(0, c + 1).trim(), par: novoPar, pausa, vel }); novoPar = false; pausa = 0; f = f.slice(c + 1).trim();
        }
        if (f) { out.push({ t: f, par: novoPar, pausa, vel }); novoPar = false; pausa = 0 }
      }
    });
    const tag = pedacos[k + 1];
    if (tag) {
      const tl = tag.toLowerCase();
      if (tl.includes('pausa')) pausa += Math.min(10, parseFloat((pedacos[k + 2] || '1').replace(',', '.')) || 1);
      else if (/devagar|lento/.test(tl)) vel = 0.8; else if (/r[aá]pido/.test(tl)) vel = 1.25; else vel = 1;
    }
  }
  if (pausa && out.length) out[out.length - 1].depois = pausa;
  return out;
}

// ---------- fonemas (espeak, via piper_phonemize) ----------
let phonP = null, fila = Promise.resolve();
function carregarScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('falha ao carregar ' + src)); document.head.appendChild(s) }) }
async function moduloFonemas() {
  if (!phonP) phonP = (async () => {
    if (!window.createPiperPhonemize) await carregarScript(PHON_BASE + '.js');
    let saida = null;
    const m = await window.createPiperPhonemize({
      print: d => { try { saida && saida(JSON.parse(d)) } catch (e) {} }, printErr: () => {},
      locateFile: u => u.endsWith('.wasm') ? PHON_BASE + '.wasm' : u.endsWith('.data') ? PHON_BASE + '.data' : u,
    });
    return { m, setSaida: f => saida = f };
  })();
  return phonP;
}
// devolve [{phonemes, ids}] para cada texto
export function fonemas(textos, lang) {
  const job = fila.then(async () => {
    const { m, setSaida } = await moduloFonemas();
    const res = [];
    setSaida(j => res.push({ phonemes: (j.phonemes || []).join(''), ids: j.phoneme_ids || [] }));
    m.callMain(['-l', lang, '--input', JSON.stringify(textos.map(t => ({ text: t }))), '--espeak_data', '/espeak-ng-data']);
    setSaida(null);
    return res;
  });
  fila = job.catch(() => {});
  return job;
}

// ---------- download com progresso e cache ----------
async function baixar(url, onProg) {
  let cache = null;
  try { cache = await caches.open('vozlimpa-modelos'); const r = await cache.match(url); if (r) return await r.arrayBuffer(); } catch (e) {}
  const r = await fetch(url); if (!r.ok) throw new Error('download ' + r.status);
  const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), partes = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; partes.push(value); n += value.length; onProg && onProg(n, total) }
  const buf = new Uint8Array(n); let o = 0; for (const p of partes) { buf.set(p, o); o += p.length }
  try { cache && await cache.put(url, new Response(buf)) } catch (e) {}
  return buf.buffer;
}

// ---------- Piper ----------
const piperS = new Map();
async function piper(v, onProg) {
  if (piperS.has(v.id)) return piperS.get(v.id);
  const p = (async () => {
    if (!window.ort) await carregarScript(ORT_URL);
    ort.env.wasm.wasmPaths = ORT_WASM;
    const cfg = JSON.parse(new TextDecoder().decode(await baixar(PIPER_HF + v.path + '.onnx.json')));
    const modelo = await baixar(PIPER_HF + v.path + '.onnx', (n, t) => onProg && onProg('Baixando a voz ' + v.nome, t ? n / t : 0));
    const sess = await ort.InferenceSession.create(modelo);
    return { sess, cfg };
  })();
  piperS.set(v.id, p); p.catch(() => piperS.delete(v.id));
  return p;
}
async function piperFalar(v, ids, vel, onProg) {
  const { sess, cfg } = await piper(v, onProg);
  const inf = cfg.inference || {};
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) / vel, inf.noise_w ?? 0.8]), [3]),
  };
  if ((cfg.num_speakers || 1) > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  const r = await sess.run(feeds);
  return { pcm: r.output.data, sr: cfg.audio.sample_rate };
}

// ---------- Kokoro ----------
let kokoroP = null;
async function kokoro(onProg) {
  if (!kokoroP) {
    kokoroP = (async () => {
      const { KokoroTTS } = await import(KOKORO_URL);
      const vistos = {};
      return KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
        dtype: 'q8', device: 'wasm',
        progress_callback: e => { if (e.status === 'progress' && e.total) { vistos[e.file] = [e.loaded, e.total]; let a = 0, b = 0; for (const [x, y] of Object.values(vistos)) { a += x; b += y } onProg && onProg('Baixando a IA de voz', a / b) } },
      });
    })();
    kokoroP.catch(() => kokoroP = null);
  }
  return kokoroP;
}
// adapta os fonemas do espeak ao alfabeto do Kokoro (como o misaki faz)
function paraKokoro(ps) {
  return ps.replace(/ʲ/g, 'j').replace(/aɪ/g, 'I').replace(/aʊ/g, 'W').replace(/eɪ/g, 'A').replace(/oʊ/g, 'O').replace(/ɔɪ/g, 'Y')
    .replace(/dʒ/g, 'ʤ').replace(/tʃ/g, 'ʧ').replace(/ts/g, 'ʦ').replace(/dz/g, 'ʣ').replace(/\u0303/g, '').trim();
}
async function kokoroFalar(v, texto, ps, vel, onProg) {
  const tts = await kokoro(onProg);
  if (v.lang.startsWith('en')) { const a = await tts.generate(texto, { voice: v.id, speed: vel }); return { pcm: a.audio, sr: a.sampling_rate } }
  const { input_ids } = tts.tokenizer(paraKokoro(ps), { truncation: true });
  const a = await tts.generate_from_ids(input_ids, { voice: v.id, speed: vel });
  return { pcm: a.audio, sr: a.sampling_rate };
}

// ---------- narração ----------
const IDIOMA_ASR = { 'pt-br': 'portuguese', 'en-us': 'english', es: 'spanish', 'fr-fr': 'french', it: 'italian' };
// opções: velocidade, pronuncia (Set de trechos para não trocar, ou false), revisar, onFrase(pcm, sr, i, total), onProg, cancelado
export async function narrar(texto, vozId, { velocidade = 1, pronuncia = new Set(), revisar = false, onFrase = null, onProg = () => {}, cancelado = () => false } = {}) {
  const v = voz(vozId);
  let trocas = [];
  if (pronuncia && v.lang === 'pt-br') { const { normalizar } = await import('./pronuncia.js?v=4'); const r = normalizar(texto, { ignorar: pronuncia }); texto = r.texto; trocas = r.trocas }
  const fs = frases(texto);
  if (!fs.length) throw new Error('vazio');
  onProg('Preparando a pronúncia…', 0);
  const fon = v.motor === 'kokoro' && v.lang.startsWith('en') ? fs.map(() => ({ phonemes: '', ids: [] })) : await fonemas(fs.map(f => f.t), v.lang);
  const partes = [], segs = []; let sr = 24000, t = 0;
  const falar = vel => v.motor === 'piper' ? piperFalar(v, fon[i].ids, vel, onProg) : kokoroFalar(v, fs[i].t, fon[i].phonemes, vel, onProg);
  var i;
  for (i = 0; i < fs.length; i++) {
    if (cancelado()) throw new Error('cancelado');
    const f = fs[i], vel = Math.max(0.5, Math.min(2.2, velocidade * f.vel));
    onProg('Gerando a voz… frase ' + (i + 1) + ' de ' + fs.length, i / fs.length);
    await pausa();
    let r = await falar(vel), a = aparar(r.pcm, r.sr), erro = 0, conferida = false;
    if (revisar && IDIOMA_ASR[v.lang] && palavras(f.t, v.lang).length >= 4) {
      onProg('Revisando a frase ' + (i + 1) + ' de ' + fs.length + '…', (i + 0.5) / fs.length);
      erro = await conferir(a, r.sr, f.t, v.lang); conferida = true;
      // tenta de novo de outro jeito e fica com a melhor versão
      const tentativas = v.motor === 'piper' ? [vel, vel] : [vel * 0.9, vel * 1.1];
      for (const vt of tentativas) {
        if (erro <= LIMITE || cancelado()) break;
        onProg('Refazendo a frase ' + (i + 1) + ' (saiu com erro)…', (i + 0.5) / fs.length);
        const r2 = await falar(Math.max(0.5, Math.min(2.2, vt))), a2 = aparar(r2.pcm, r2.sr), e2 = await conferir(a2, r2.sr, f.t, v.lang);
        if (e2 < erro) { r = r2; a = a2; erro = e2 }
      }
    }
    sr = r.sr;
    const gap = Math.round(sr * ((i === 0 ? 0 : f.par ? 0.55 : 0.18) + (f.pausa || 0)));
    if (gap) { partes.push(new Float32Array(gap)); t += gap / sr }
    segs.push({ t: f.t, ini: t, fim: t + a.length / sr, revisar: conferida && erro > LIMITE });
    partes.push(a); t += a.length / sr;
    if (onFrase) try { onFrase(a, sr, i, fs.length, gap / sr) } catch (e) {}
  }
  const fim = fs[fs.length - 1].depois || 0;
  partes.push(new Float32Array(Math.round(sr * (0.3 + fim))));
  const n = partes.reduce((s, p) => s + p.length, 0), pcm = new Float32Array(n); let o = 0;
  for (const p of partes) { pcm.set(p, o); o += p.length }
  onProg('Pronto', 1);
  return { pcm, sr, segs, trocas };
}

// ---------- revisor: transcreve a frase e compara com o texto ----------
const LIMITE = 0.34;
function palavras(s, lang) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñç\s]/g, ' ').split(/\s+/).filter(Boolean);
}
async function normTexto(s, lang) {
  if (lang === 'pt-br') { const { normalizar } = await import('./pronuncia.js?v=4'); s = normalizar(s).texto }
  return palavras(s, lang);
}
function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// devolve a fração de palavras erradas (0 = perfeita)
export async function conferir(pcm, sr, texto, lang) {
  try {
    const asr = await carregarAsr('base');
    const a16 = await para(pcm, sr, 16000);
    const r = await asr(a16, { language: IDIOMA_ASR[lang] || 'portuguese', task: 'transcribe' });
    const ref = await normTexto(texto, lang), hip = await normTexto(r.text || '', lang);
    const d = distancia(ref, hip);
    return d <= 1 && ref.length <= 6 ? 0 : d / Math.max(1, ref.length);   // frase curta: tolera 1 palavra
  } catch (e) { console.warn('revisor', e); return 0 }
}

// tira silêncio do começo e do fim de cada frase
function aparar(d, sr) {
  const thr = 0.004, m = Math.round(sr * 0.04); let a = 0, b = d.length - 1;
  while (a < b && Math.abs(d[a]) < thr) a++;
  while (b > a && Math.abs(d[b]) < thr) b--;
  return d.slice(Math.max(0, a - m), Math.min(d.length, b + m));
}

// ---------- transcrição (Whisper) ----------
const asrP = {};
function carregarAsr(modelo, onProg = () => {}) {
  const id = modelo === 'small' ? 'onnx-community/whisper-small' : 'onnx-community/whisper-base';
  if (!asrP[id]) {
    asrP[id] = (async () => {
      const { pipeline } = await import(TRANSFORMERS_URL);
      const vistos = {};
      return pipeline('automatic-speech-recognition', id, {
        dtype: 'q8', device: 'wasm',
        progress_callback: e => { if (e.status === 'progress' && e.total) { vistos[e.file] = [e.loaded, e.total]; let a = 0, b = 0; for (const [x, y] of Object.values(vistos)) { a += x; b += y } onProg('Baixando a IA de transcrição', a / b) } },
      });
    })();
    asrP[id].catch(() => delete asrP[id]);
  }
  return asrP[id];
}
export async function transcrever(pcm16k, { modelo = 'base', idioma = 'portuguese', onProg = () => {} } = {}) {
  const asr = await carregarAsr(modelo, onProg);
  const dur = pcm16k.length / 16000, J = 30, total = Math.max(1, Math.ceil(dur / J));
  const segs = [];
  for (let k = 0; k < total; k++) {   // janelas de 30 s, para mostrar o andamento
    onProg('Transcrevendo… ' + Math.round(k / total * 100) + '%', k / total);
    await pausa();
    const ini = k * J, pedaco = pcm16k.subarray(Math.round(ini * 16000), Math.min(pcm16k.length, Math.round((ini + J) * 16000)));
    if (pedaco.length < 1600) continue;
    const opts = { return_timestamps: true, task: 'transcribe' };
    if (idioma !== 'auto') opts.language = idioma;
    let r;
    try { r = await asr(pedaco, opts) }
    catch (e) { try { r = await asr(pedaco, { task: 'transcribe', ...(opts.language ? { language: opts.language } : {}) }); r.chunks = null } catch (e2) { continue } }
    for (const c of (r.chunks || [{ text: r.text, timestamp: [0, pedaco.length / 16000] }])) {
      const txt = (c.text || '').trim(); if (!txt) continue;
      const a = ini + (c.timestamp[0] ?? 0), b = ini + (c.timestamp[1] ?? Math.min(J, pedaco.length / 16000));
      segs.push({ t: txt, ini: a, fim: Math.max(a + 0.3, b) });
    }
  }
  onProg('Pronto', 1);
  return { texto: segs.map(s => s.t).join(' ').replace(/\s+/g, ' ').trim(), segs };
}

// ---------- utilidades ----------
const tc = s => { const ms = Math.max(0, Math.round(s * 1000)), h = ms / 3600000 | 0, m = ms / 60000 % 60 | 0, se = ms / 1000 % 60 | 0, r = ms % 1000, p = (n, k = 2) => String(n).padStart(k, '0'); return `${p(h)}:${p(m)}:${p(se)},${p(r, 3)}` };
// SRT com no máximo ~84 caracteres por legenda
export function srt(segs) {
  const out = [];
  for (const s of segs) {
    const pal = s.t.split(/\s+/), blocos = []; let cur = '';
    for (const w of pal) { if ((cur + ' ' + w).trim().length > 84 && cur) { blocos.push(cur); cur = w } else cur = (cur + ' ' + w).trim() }
    if (cur) blocos.push(cur);
    const tot = blocos.reduce((a, b) => a + b.length, 0) || 1; let t = s.ini;
    for (const b of blocos) { const d = (s.fim - s.ini) * b.length / tot; out.push({ ini: t, fim: t + d, t: b }); t += d }
  }
  return out.map((s, i) => `${i + 1}\n${tc(s.ini)} --> ${tc(s.fim)}\n${s.t}\n`).join('\n');
}
export async function para(pcm, sr, alvo) {
  if (sr === alvo) return pcm;
  const n = Math.round(pcm.length * alvo / sr), c = new OfflineAudioContext(1, n, alvo), b = c.createBuffer(1, pcm.length, sr);
  b.copyToChannel(pcm, 0); const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start();
  return (await c.startRendering()).getChannelData(0).slice();
}
export async function decodificar(file, alvo) {
  const ab = await new OfflineAudioContext(1, 1, alvo).decodeAudioData(await file.arrayBuffer());
  const n = ab.length, m = new Float32Array(n), ch = ab.numberOfChannels;
  for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) m[i] += d[i] / ch }
  return m;
}
