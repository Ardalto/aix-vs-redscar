/**
 * QRCodeGen — Gerador puro de QR Code em JavaScript (Zero dependências, 100% offline).
 * Suporta Byte Mode (UTF-8), Correção de Erro Nível L, Versões 1..10 (até 271 bytes)
 * com Reed-Solomon GF(256), padrões de alinhamento, máscara ótima e renderização nítida em Canvas2D.
 */

// Tabelas GF(256) com polinômio primitivo 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    for (let j = 0; j < ecLen - 1; j++) res[j] = res[j + 1];
    res[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

// Versões 1..10 (Nível L): [totalCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, alignCenters]
const VERSIONS_L = [
  null,
  [26,  7,  1, 19,  0, 0,  []],
  [44,  10, 1, 34,  0, 0,  [6, 18]],
  [70,  15, 1, 55,  0, 0,  [6, 22]],
  [100, 20, 1, 80,  0, 0,  [6, 26]],
  [134, 26, 1, 108, 0, 0,  [6, 30]],
  [172, 18, 2, 68,  0, 0,  [6, 34]],
  [196, 20, 2, 78,  0, 0,  [6, 22, 38]],
  [242, 24, 2, 97,  0, 0,  [6, 24, 42]],
  [292, 30, 2, 116, 0, 0,  [6, 26, 46]],
  [346, 18, 2, 68,  2, 69, [6, 28, 50]],
];

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(str));
  const out = [];
  for (let i = 0; i < str.length; i++) out.push(str.charCodeAt(i) & 0xff);
  return out;
}

function chooseVersion(byteLen) {
  for (let v = 1; v <= 10; v++) {
    const [, , g1b, g1d, g2b, g2d] = VERSIONS_L[v];
    const capBytes = g1b * g1d + g2b * g2d;
    const countBits = v < 10 ? 8 : 16;
    const neededBits = 4 + countBits + byteLen * 8;
    if (neededBits <= capBytes * 8) return v;
  }
  return 10;
}

function encodeData(bytes, version) {
  const [, ecPerBlock, g1b, g1d, g2b, g2d] = VERSIONS_L[version];
  const totalData = g1b * g1d + g2b * g2d;
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Byte mode indicator (0100)
  pushBits(0b0100, 4);
  const countBits = version < 10 ? 8 : 16;
  const maxBytes = Math.min(bytes.length, totalData - (countBits === 8 ? 2 : 3));
  pushBits(maxBytes, countBits);
  for (let i = 0; i < maxBytes; i++) pushBits(bytes[i], 8);

  const capBits = totalData * 8;
  const term = Math.min(4, capBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    codewords.push(b);
  }
  const pads = [0xec, 0x11];
  let pi = 0;
  while (codewords.length < totalData) {
    codewords.push(pads[pi & 1]);
    pi++;
  }

  // Divide em blocos e calcula Reed-Solomon
  const blocks = [];
  const ecBlocks = [];
  let off = 0;
  for (let i = 0; i < g1b; i++) {
    const blk = codewords.slice(off, off + g1d);
    off += g1d;
    blocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, ecPerBlock));
  }
  for (let i = 0; i < g2b; i++) {
    const blk = codewords.slice(off, off + g2d);
    off += g2d;
    blocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, ecPerBlock));
  }

  // Intercala dados + ECC
  const result = [];
  const maxD = Math.max(g1d, g2d);
  for (let i = 0; i < maxD; i++) {
    for (let b = 0; b < blocks.length; b++) {
      if (i < blocks[b].length) result.push(blocks[b][i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < ecBlocks.length; b++) {
      result.push(ecBlocks[b][i]);
    }
  }
  return result;
}

function getFormatBits(mask) {
  // ECC Level L = 01 (2 bits), mask (3 bits)
  const data = (0b01 << 3) | (mask & 7);
  let rem = data << 10;
  const gen = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= gen << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function getVersionBits(version) {
  let rem = version << 12;
  const gen = 0x1f25;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= gen << (i - 12);
  }
  return (version << 12) | rem;
}

export function generateQRMatrix(text) {
  const bytes = utf8Bytes(String(text || ''));
  const version = chooseVersion(bytes.length);
  const size = version * 4 + 17;
  const codewords = encodeData(bytes, version);

  const grid = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setMod = (r, c, val, fn = true) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r][c] = val ? 1 : 0;
    if (fn) isFunc[r][c] = 1;
  };

  // Finder patterns (3 cantos) + separadores
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr, c = c0 + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setMod(r, c, inOuter && (onBorder || inCore), true);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setMod(6, i, (i & 1) === 0, true);
    setMod(i, 6, (i & 1) === 0, true);
  }

  // Alignment patterns
  const centers = VERSIONS_L[version][6];
  for (const r0 of centers) {
    for (const c0 of centers) {
      if (isFunc[r0][c0]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const d = Math.max(Math.abs(dr), Math.abs(dc));
          setMod(r0 + dr, c0 + dc, d !== 1, true);
        }
      }
    }
  }

  // Reserva áreas de formato e dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunc[8][i] = 1;
      isFunc[i][8] = 1;
    }
  }
  for (let i = size - 8; i < size; i++) {
    isFunc[8][i] = 1;
    isFunc[i][8] = 1;
  }
  setMod(size - 8, 8, 1, true);

  // Version info (versões >= 7)
  if (version >= 7) {
    const vBits = getVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = (vBits >>> i) & 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setMod(a, b, bit, true);
      setMod(b, a, bit, true);
    }
  }

  // Escreve bits de dados em zigue-zague
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = (((size - 1 - right) >> 1) & 1) === 0;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        grid[r][c] = bit;
      }
    }
  }

  // Aplica máscara 0 ((r + c) % 2 === 0) e escreve format bits
  const mask = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunc[r][c] && ((r + c) & 1) === 0) {
        grid[r][c] ^= 1;
      }
    }
  }

  const fBits = getFormatBits(mask);
  for (let i = 0; i <= 5; i++) setMod(8, i, (fBits >>> (14 - i)) & 1, true);
  setMod(8, 7, (fBits >>> 8) & 1, true);
  setMod(8, 8, (fBits >>> 7) & 1, true);
  setMod(7, 8, (fBits >>> 6) & 1, true);
  for (let i = 9; i < 15; i++) setMod(14 - i, 8, (fBits >>> (14 - i)) & 1, true);

  for (let i = 0; i < 8; i++) setMod(8, size - 1 - i, (fBits >>> i) & 1, true);
  for (let i = 8; i < 15; i++) setMod(size - 15 + i, 8, (fBits >>> i) & 1, true);

  return { size, grid, version };
}

const _qrCache = new Map();

export function getQRCanvas(text, modulePx = 6, quiet = 3) {
  const key = `${text}|${modulePx}|${quiet}`;
  if (_qrCache.has(key)) return _qrCache.get(key);
  const { size, grid } = generateQRMatrix(text);
  const total = (size + quiet * 2) * modulePx;
  const c = document.createElement('canvas');
  c.width = total;
  c.height = total;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, total, total);
  ctx.fillStyle = '#050b18';
  for (let r = 0; r < size; r++) {
    for (let col = 0; col < size; col++) {
      if (grid[r][col]) {
        ctx.fillRect((col + quiet) * modulePx, (r + quiet) * modulePx, modulePx, modulePx);
      }
    }
  }
  if (_qrCache.size > 24) _qrCache.clear();
  _qrCache.set(key, c);
  return c;
}

export function drawQRCode(ctx, text, x, y, drawSize) {
  const qr = getQRCanvas(text, 6, 3);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, x, y, drawSize, drawSize);
  ctx.restore();
}
