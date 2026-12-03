'use strict';
(function(root) {
  // ISO/IEC 18004 Byte-mode QR generator for Versions 1-10 (ECC L and M).
  const ALIGN = [
    [],
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50]
  ];

  // [totalCodewords, ecPerBlock, [[count1, data1], [count2, data2]?]]
  const RS_TABLE = {
    L: [
      null,
      [26, 7, [[1, 19]]],
      [44, 10, [[1, 34]]],
      [70, 15, [[1, 55]]],
      [100, 20, [[1, 80]]],
      [134, 26, [[1, 108]]],
      [172, 18, [[2, 68]]],
      [196, 20, [[2, 78]]],
      [242, 24, [[2, 97]]],
      [292, 30, [[2, 116]]],
      [346, 18, [[2, 68], [2, 69]]]
    ],
    M: [
      null,
      [26, 10, [[1, 16]]],
      [44, 16, [[1, 28]]],
      [70, 26, [[1, 44]]],
      [100, 18, [[2, 32]]],
      [134, 24, [[2, 43]]],
      [172, 16, [[4, 27]]],
      [196, 18, [[4, 31]]],
      [242, 22, [[2, 38], [2, 39]]],
      [292, 22, [[3, 36], [2, 37]]],
      [346, 26, [[4, 43], [1, 44]]]
    ]
  };

  const ECC_BITS = { L: 1, M: 0, Q: 3, H: 2 };

  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  }

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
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

  function rsEncode(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const buf = new Uint8Array(data.length + ecLen);
    buf.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const coef = buf[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          buf[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return buf.slice(data.length);
  }

  function utf8Bytes(text) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(String(text || '')));
    }
    const s = unescape(encodeURIComponent(String(text || '')));
    const out = [];
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  function selectVersion(byteLen, ecc) {
    const table = RS_TABLE[ecc] || RS_TABLE.L;
    for (let v = 1; v <= 10; v++) {
      const entry = table[v];
      const totalDataCw = entry[2].reduce((sum, g) => sum + g[0] * g[1], 0);
      const countBits = v >= 10 ? 16 : 8;
      const neededBits = 4 + countBits + byteLen * 8;
      if (neededBits <= totalDataCw * 8) return v;
    }
    return 0;
  }

  function pushBits(arr, val, len) {
    for (let i = len - 1; i >= 0; i--) arr.push((val >>> i) & 1);
  }

  function buildCodewords(bytes, version, ecc) {
    const spec = RS_TABLE[ecc][version];
    const totalDataCw = spec[2].reduce((sum, g) => sum + g[0] * g[1], 0);
    const countBits = version >= 10 ? 16 : 8;
    const bits = [];
    pushBits(bits, 4, 4); // Byte mode
    pushBits(bits, bytes.length, countBits);
    for (const b of bytes) pushBits(bits, b, 8);
    const maxBits = totalDataCw * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const dataCw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      dataCw.push(byte);
    }
    const pads = [0xec, 0x11];
    for (let p = 0; dataCw.length < totalDataCw; p++) {
      dataCw.push(pads[p & 1]);
    }

    const ecLen = spec[1];
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [count, len] of spec[2]) {
      for (let i = 0; i < count; i++) {
        const block = dataCw.slice(offset, offset + len);
        offset += len;
        dataBlocks.push(block);
        ecBlocks.push(Array.from(rsEncode(block, ecLen)));
      }
    }

    const interleaved = [];
    const maxDataLen = Math.max(...dataBlocks.map(b => b.length));
    for (let i = 0; i < maxDataLen; i++) {
      for (const b of dataBlocks) {
        if (i < b.length) interleaved.push(b[i]);
      }
    }
    for (let i = 0; i < ecLen; i++) {
      for (const b of ecBlocks) interleaved.push(b[i]);
    }
    return interleaved;
  }

  function createMatrix(version) {
    const n = 17 + 4 * version;
    const grid = Array.from({ length: n }, () => new Int8Array(n)); // 0/1
    const fnMask = Array.from({ length: n }, () => new Uint8Array(n)); // 1 = reserved

    function setFn(r, c, val) {
      if (r < 0 || r >= n || c < 0 || c >= n) return;
      grid[r][c] = val ? 1 : 0;
      fnMask[r][c] = 1;
    }

    function drawFinder(r0, c0) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || r >= n || c < 0 || c >= n) continue;
          const on =
            dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFn(r, c, on);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);

    const coords = ALIGN[version];
    for (const r0 of coords) {
      for (const c0 of coords) {
        if (fnMask[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const d = Math.max(Math.abs(dr), Math.abs(dc));
            setFn(r0 + dr, c0 + dc, d !== 1);
          }
        }
      }
    }

    for (let i = 8; i < n - 8; i++) {
      const bit = i % 2 === 0;
      if (!fnMask[6][i]) setFn(6, i, bit);
      if (!fnMask[i][6]) setFn(i, 6, bit);
    }

    // Dark module & reserve format info positions
    setFn(4 * version + 9, 8, 1);
    for (let i = 0; i <= 8; i++) {
      if (!fnMask[8][i]) fnMask[8][i] = 1;
      if (!fnMask[i][8]) fnMask[i][8] = 1;
    }
    for (let i = 0; i < 8; i++) {
      if (!fnMask[8][n - 1 - i]) fnMask[8][n - 1 - i] = 1;
      if (i < 7 && !fnMask[n - 1 - i][8]) fnMask[n - 1 - i][8] = 1;
    }

    if (version >= 7) {
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 3; j++) {
          fnMask[i][n - 11 + j] = 1;
          fnMask[n - 11 + j][i] = 1;
        }
      }
    }

    return { n, grid, fnMask };
  }

  function placeData(matrix, codewords) {
    const { n, grid, fnMask } = matrix;
    const totalBits = codewords.length * 8;
    let bitIdx = 0;
    let dir = -1;
    for (let col = n - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < n; step++) {
        const r = dir === -1 ? n - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (fnMask[r][c]) continue;
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          }
          grid[r][c] = bit;
          bitIdx++;
        }
      }
      dir = -dir;
    }
  }

  function maskBit(maskId, r, c) {
    switch (maskId) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
      default: return false;
    }
  }

  function bchFormatBits(ecc, maskId) {
    const data = (ECC_BITS[ecc] << 3) | maskId;
    let rem = data << 10;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function bchVersionBits(version) {
    let rem = version << 12;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    return (version << 12) | rem;
  }

  function applyFormatAndVersion(grid, n, version, ecc, maskId) {
    const fmt = bchFormatBits(ecc, maskId);
    const tlCoords = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    for (let i = 0; i < 15; i++) {
      const bit = (fmt >>> (14 - i)) & 1;
      const [r, c] = tlCoords[i];
      grid[r][c] = bit;
      if (i < 7) {
        grid[n - 1 - i][8] = bit;
      } else {
        grid[8][n - 15 + i] = bit;
      }
    }
    if (version >= 7) {
      const ver = bchVersionBits(version);
      for (let i = 0; i < 18; i++) {
        const bit = (ver >>> i) & 1;
        const row = Math.floor(i / 3);
        const col = n - 11 + (i % 3);
        grid[row][col] = bit;
        grid[col][row] = bit;
      }
    }
  }

  function penaltyScore(grid, n) {
    let score = 0;
    // N1: adjacent same-color runs >= 5
    for (let r = 0; r < n; r++) {
      let run = 1;
      for (let c = 1; c < n; c++) {
        if (grid[r][c] === grid[r][c - 1]) run++;
        else { if (run >= 5) score += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    for (let c = 0; c < n; c++) {
      let run = 1;
      for (let r = 1; r < n; r++) {
        if (grid[r][c] === grid[r - 1][c]) run++;
        else { if (run >= 5) score += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    // N2: 2x2 blocks
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const v = grid[r][c];
        if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
      }
    }
    // N3: finder-like 1:1:3:1:1 patterns with 4-module white margin
    const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    const p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c <= n - 11; c++) {
        let m1 = true, m2 = true;
        for (let k = 0; k < 11; k++) {
          if (grid[r][c + k] !== p1[k]) m1 = false;
          if (grid[r][c + k] !== p2[k]) m2 = false;
        }
        if (m1 || m2) score += 40;
      }
    }
    for (let c = 0; c < n; c++) {
      for (let r = 0; r <= n - 11; r++) {
        let m1 = true, m2 = true;
        for (let k = 0; k < 11; k++) {
          if (grid[r + k][c] !== p1[k]) m1 = false;
          if (grid[r + k][c] !== p2[k]) m2 = false;
        }
        if (m1 || m2) score += 40;
      }
    }
    // N4: dark module ratio balance
    let dark = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) dark += grid[r][c];
    }
    const pct = (dark * 100) / (n * n);
    const k = Math.floor(Math.abs(pct - 50) / 5);
    score += k * 10;
    return score;
  }

  function encodeMatrix(text, options = {}) {
    const bytes = utf8Bytes(text);
    let ecc = options.ecc === 'M' ? 'M' : 'L';
    let version = selectVersion(bytes.length, ecc);
    if (!version && ecc === 'M') {
      ecc = 'L';
      version = selectVersion(bytes.length, 'L');
    }
    if (!version) throw new Error('QR payload exceeds version 10 capacity');

    const codewords = buildCodewords(bytes, version, ecc);
    const base = createMatrix(version);
    placeData(base, codewords);

    let bestMask = 0;
    let bestScore = Infinity;
    let bestGrid = null;
    for (let mask = 0; mask < 8; mask++) {
      const candidate = base.grid.map((row, r) => {
        const copy = new Int8Array(row);
        for (let c = 0; c < base.n; c++) {
          if (!base.fnMask[r][c] && maskBit(mask, r, c)) copy[c] ^= 1;
        }
        return copy;
      });
      applyFormatAndVersion(candidate, base.n, version, ecc, mask);
      const s = penaltyScore(candidate, base.n);
      if (s < bestScore) {
        bestScore = s;
        bestMask = mask;
        bestGrid = candidate;
      }
    }
    return {
      version,
      ecc,
      mask: bestMask,
      size: base.n,
      modules: bestGrid.map(r => Array.from(r))
    };
  }

  function toSvg(text, options = {}) {
    const quiet = Number.isInteger(options.quiet) ? options.quiet : 2;
    const fg = options.fg || '#111111';
    const bg = options.bg || '#ffffff';
    const { size, modules } = encodeMatrix(text, options);
    const total = size + quiet * 2;
    let path = '';
    for (let r = 0; r < size; r++) {
      const row = modules[r];
      let c = 0;
      while (c < size) {
        if (!row[c]) { c++; continue; }
        let end = c + 1;
        while (end < size && row[end]) end++;
        path += `M${c + quiet},${r + quiet}h${end - c}v1h${c - end}z`;
        c = end;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="${String(options.label || 'QRコード').replace(/"/g, '')}"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${path}" fill="${fg}"/></svg>`;
  }

  function toDataUri(text, options = {}) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(toSvg(text, options));
  }

  const api = { encodeMatrix, toSvg, toDataUri };
  root.RecruitingQR = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
