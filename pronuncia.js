// Voz Limpa — pronúncia brasileira automática.
// Reescreve o texto do jeito que se fala: valores, horas, datas, telefones, números e siglas.
// normalizar(texto, {ignorar:Set}) → {texto, trocas:[{de, para}]}

const UN = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CEN = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
const fem = s => s.replace(/\bum\b/g, 'uma').replace(/\bdois\b/g, 'duas').replace(/entos\b/g, 'entas');

function ate999(n) {
  if (n < 20) return UN[n];
  if (n < 100) return DEZ[n / 10 | 0] + (n % 10 ? ' e ' + UN[n % 10] : '');
  if (n === 100) return 'cem';
  return CEN[n / 100 | 0] + (n % 100 ? ' e ' + ate999(n % 100) : '');
}
export function extenso(n, { feminino = false } = {}) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return 'zero';
  const grupos = [];
  for (let x = n; x > 0; x = Math.floor(x / 1000)) grupos.push(x % 1000);
  const nomes = [['', ''], ['mil', 'mil'], ['milhão', 'milhões'], ['bilhão', 'bilhões']];
  const partes = [];
  for (let i = grupos.length - 1; i >= 0; i--) {
    const g = grupos[i]; if (!g) continue;
    let s = (i === 1 && g === 1) ? '' : ate999(g);
    if (feminino && i < 2) s = fem(s);
    const nome = i === 0 ? '' : (g === 1 ? nomes[i][0] : nomes[i][1]);
    partes.push({ s: (s + ' ' + nome).trim(), g, i });
  }
  // "e" antes do último grupo quando ele é < 100 ou centena redonda
  let out = '';
  partes.forEach((p, k) => {
    if (k === 0) out = p.s;
    else { const ult = k === partes.length - 1 && p.i === 0; out += (ult && (p.g < 100 || p.g % 100 === 0) ? ' e ' : ' ') + p.s }
  });
  return out.replace(/\s+/g, ' ').trim();
}
const ORD_U = ['', 'primeir', 'segund', 'terceir', 'quart', 'quint', 'sext', 'sétim', 'oitav', 'non'];
const ORD_D = ['', 'décim', 'vigésim', 'trigésim', 'quadragésim', 'quinquagésim', 'sexagésim', 'septuagésim', 'octogésim', 'nonagésim'];
function ordinal(n, f) {
  const e = f ? 'a' : 'o';
  if (n === 100) return 'centésim' + e;
  if (n > 100 || n < 1) return extenso(n, { feminino: f });
  const d = n / 10 | 0, u = n % 10;
  return [d ? ORD_D[d] + e : '', u ? ORD_U[u] + e : ''].filter(Boolean).join(' ');
}
const DIG = d => UN[+d];
const MESES = ['', 'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const LETRA = { A: 'á', B: 'bê', C: 'cê', D: 'dê', E: 'é', F: 'éfe', G: 'gê', H: 'agá', I: 'í', J: 'jóta', K: 'cá', L: 'éle', M: 'ême', N: 'êne', O: 'ó', P: 'pê', Q: 'quê', R: 'érre', S: 'ésse', T: 'tê', U: 'ú', V: 'vê', W: 'dáblio', X: 'xís', Y: 'ípsilon', Z: 'zê' };
const soletrar = s => s.split('').map(c => LETRA[c] || c).join(' ');
const SIGLAS = {
  'INSS': 'í êne ésse ésse', 'SUS': 'sus', 'ONG': 'ongue', 'EUA': 'é ú á', 'PIX': 'píx', 'CEP': 'cép', 'DETRAN': 'detrân', 'IPVA': 'í pê vê á',
  'WhatsApp': 'uótsap', 'Whatsapp': 'uótsap', 'whatsapp': 'uótsap', 'Wi-Fi': 'uai fai', 'wi-fi': 'uai fai', 'wifi': 'uai fai', 'YouTube': 'iutúbi', 'Youtube': 'iutúbi',
  'online': 'onláine', 'Online': 'onláine', 'delivery': 'delíveri', 'Delivery': 'delíveri', 'show': 'chou', 'Show': 'chou', 'gospel': 'góspel', 'Gospel': 'góspel',
  'web': 'uéb', 'Web': 'uéb', 'site': 'sáite', 'Site': 'sáite', 'e-mail': 'iméiu', 'email': 'iméiu', 'Instagram': 'instagrãm', 'Facebook': 'feicebúqui',
};
const UNID = { km: ['quilômetro', 'quilômetros'], kg: ['quilo', 'quilos'], g: ['grama', 'gramas'], ml: ['mililitro', 'mililitros'], l: ['litro', 'litros'], m: ['metro', 'metros'], 'm²': ['metro quadrado', 'metros quadrados'], cm: ['centímetro', 'centímetros'] };

const num = s => parseInt(String(s).replace(/\./g, ''), 10);
function decimal(s, unidade) {
  const [i, d] = s.split(',');
  let out = extenso(num(i));
  if (d) out += ' vírgula ' + (d.length <= 2 && d[0] !== '0' ? extenso(+d) : d.split('').map(DIG).join(' '));
  return out;
}

const REGRAS = [
  // dinheiro: R$ 47,90 / R$ 1.250 / R$1,50
  [/R\$\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/g, (m, r, c) => {
    const reais = num(r), cent = c ? +(c.length === 1 ? c + '0' : c) : 0;
    const pr = reais ? extenso(reais) + (reais === 1 ? ' real' : (reais % 1000000 === 0 ? ' de reais' : ' reais')) : '';
    const pc = cent ? extenso(cent) + (cent === 1 ? ' centavo' : ' centavos') : '';
    return [pr, pc].filter(Boolean).join(' e ') || 'zero real';
  }],
  // parcelas: 10x
  [/\b(\d{1,2})\s?x\b/g, (m, n) => extenso(+n) + (+n === 1 ? ' vez' : ' vezes')],
  // porcentagem
  [/(\d+(?:,\d+)?)\s?%/g, (m, v) => decimal(v) + ' por cento'],
  // datas 29/12/2026 ou 29/12
  [/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g, (m, d, me, a) => {
    d = +d; me = +me; if (!(d >= 1 && d <= 31 && me >= 1 && me <= 12)) return m;
    let s = (d === 1 ? 'primeiro' : extenso(d)) + ' de ' + MESES[me];
    if (a) { let y = +a; if (a.length === 2) y += 2000; s += ' de ' + extenso(y) }
    return s;
  }],
  // horas: 10h30, 10h, 10:30h, 10:30
  [/\b([01]?\d|2[0-3])(?:h|:)([0-5]\d)(?:\s?(?:h|hs|horas)\b)?/g, (m, h, mi) => horas(+h, +mi)],
  [/\b([01]?\d|2[0-3])\s?(?:h|hs)\b/g, (m, h) => horas(+h, 0)],
  // telefones: (74) 99971-8952 / 74 99971-8952 / 99971-8952
  [/(?:\(?\b(\d{2})\)?\s?)?\b(9?\d{4})[-\s](\d{4})\b/g, (m, ddd, a, b) => [ddd, a, b].filter(Boolean).map(g => g.split('').map(DIG).join(' ')).join(', ')],
  // ordinais 1º 2ª 3°
  [/\b(\d{1,3})\s?([ºª°])/g, (m, n, s) => ordinal(+n, s === 'ª')],
  // número + unidade: 5 km, 2kg
  [/\b(\d+(?:,\d+)?)\s?(km|kg|ml|cm|m²|g|l|m)\b/g, (m, v, u) => { const n = +v.replace(',', '.'); return decimal(v) + ' ' + UNID[u][n === 1 ? 0 : 1] }],
  // números com milhar e decimais
  [/\b\d{1,3}(?:\.\d{3})+(?:,\d+)?\b/g, m => decimal(m)],
  [/\b\d+,\d+\b/g, m => decimal(m)],
  // números soltos (muito longos são lidos dígito a dígito)
  [/\b\d+\b/g, m => m.length > 9 ? m.split('').map(DIG).join(' ') : extenso(+m)],
];
function horas(h, mi) {
  const ph = h === 0 ? 'meia-noite' : h === 12 && !mi ? 'meio-dia' : extenso(h, { feminino: true }) + (h === 1 ? ' hora' : ' horas');
  if (!mi) return ph;
  return ph + ' e ' + extenso(mi) + (mi === 1 ? ' minuto' : ' minutos');
}

export function normalizar(texto, { ignorar = new Set() } = {}) {
  const trocas = [], vistos = new Set(), guard = [];
  // trechos protegidos viram um caractere privado, para nenhuma regra mexer de novo
  const proteger = s => { guard.push(s); return String.fromCharCode(0xE000 + guard.length - 1) };
  let t = texto.replace(/\[[^\]]{1,30}\]/g, proteger);   // marcações [pausa 2s] etc.
  for (const [re, fn] of REGRAS) {
    t = t.replace(re, (...a) => {
      const m = a[0]; if (ignorar.has(m)) return proteger(m);
      const out = fn(...a); if (out === m) return m;
      if (!vistos.has(m)) { vistos.add(m); trocas.push({ de: m, para: out }) }
      return proteger(out);
    });
  }
  // siglas e palavras estrangeiras comuns
  t = t.replace(/[A-Za-zÀ-ú][A-Za-zÀ-ú-]*[A-Za-zÀ-ú]/g, w => {
    if (ignorar.has(w)) return w;
    let out = SIGLAS[w];
    if (!out && /^[A-Z]{2,5}$/.test(w) && !/[AEIOU]/.test(w)) out = soletrar(w);  // CPF, CNPJ, TV, FM
    if (!out) return w;
    if (!vistos.has(w)) { vistos.add(w); trocas.push({ de: w, para: out }) }
    return out;
  });
  for (let k = 0; k < 3; k++) t = t.replace(/[\uE000-\uF8FF]/g, c => guard[c.charCodeAt(0) - 0xE000]);
  return { texto: t, trocas };
}
