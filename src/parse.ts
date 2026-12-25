const crc = Uint32Array.from({ length: 256 }, (_, c) => {
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  return c;
});
const pngImageChunks = new Set([
  "IHDR",
  "IDAT",
  "PLTE",
  "tRNS",
  "iCCP",
  "cHRM",
  "sRGB",
  "gAMA",
  "sBIT",
  "cICP",
  "mDCV",
  "cLLI",
  "bKGD",
]);
export function samePayload(before: Uint8Array[], after: Uint8Array[]) {
  if (!before.length || before.length !== after.length) return false;
  return before.every((part, i) => {
    const other = after[i];
    if (part.length !== other.length) return false;
    for (let j = 0; j < part.length; j++)
      if (part[j] !== other[j]) return false;
    return true;
  });
}
export function inspect(b: Uint8Array, original = false, parts?: Uint8Array[]) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength),
    n = b.length;
  const str = (i: number, l: number) =>
    String.fromCharCode(...b.subarray(i, i + l));
  const check = (ok: boolean) => {
    if (!ok)
      throw Error(
        original
          ? "Invalid or incomplete original. Choose an unmodified camera photo."
          : "Invalid or incomplete photo. Choose a static PNG, JPEG or WebP.",
      );
  };
  let w = 0,
    h = 0,
    containers = 0,
    format = "",
    profile = false,
    highDepth = false,
    alpha = false,
    pixels = 0,
    trailingChunks = false;
  if (str(0, 8) === "\x89PNG\r\n\x1a\n") {
    format = "png";
    let i = 8,
      dataStarted = false,
      end = false;
    while (i < n) {
      check(i + 12 <= n);
      const len = v.getUint32(i),
        t = str(i + 4, 4),
        next = i + 12 + len;
      check(next <= n && !end);
      let c = -1;
      for (let j = i + 4; j < next - 4; j++)
        c = crc[(c ^ b[j]) & 255] ^ (c >>> 8);
      check(~c >>> 0 === v.getUint32(next - 4));
      if (i === 8) {
        check(t === "IHDR" && len === 13);
        w = v.getUint32(i + 8);
        h = v.getUint32(i + 12);
        const depth = b[i + 16],
          color = b[i + 17];
        const depths =
          color === 0
            ? [1, 2, 4, 8, 16]
            : color === 3
              ? [1, 2, 4, 8]
              : [2, 4, 6].includes(color)
                ? [8, 16]
                : [];
        check(
          depths.includes(depth) && !b[i + 18] && !b[i + 19] && b[i + 20] < 2,
        );
        highDepth = depth > 8;
        alpha = color === 4 || color === 6;
      } else check(t !== "IHDR");
      if (t === "tRNS") alpha = true;
      if (t === "iCCP") profile = true;
      if (t === "cICP") highDepth = true;
      if (t === "acTL") throw Error("Animated PNG is unsupported");
      if (t === "caBX") containers++;
      if (t === "IDAT") {
        check(!trailingChunks);
        dataStarted = true;
        pixels += len;
      } else if (dataStarted && t !== "IEND") trailingChunks = true;
      if (parts && pngImageChunks.has(t)) {
        check(parts.length < 262144);
        parts.push(b.subarray(i, next));
      }
      if (t === "IEND") {
        check(len === 0);
        end = true;
      }
      i = next;
    }
    check(end);
  } else if (str(0, 2) === "\xff\xd8") {
    format = "jpg";
    let i = 2,
      scan = false,
      end = false;
    while (i < n) {
      if (scan && b[i] !== 255) {
        i++;
        continue;
      }
      check(b[i++] === 255);
      while (b[i] === 255) i++;
      const m = b[i++];
      if (scan && (m === 0 || (m >= 208 && m <= 215))) continue;
      if (m === 217) {
        end = true;
        break;
      }
      check(i + 2 <= n && m !== 216);
      const len = v.getUint16(i);
      check(len >= 2 && i + len <= n);
      if ([192, 193, 194].includes(m)) {
        check(!w && len >= 11 && len === 8 + 3 * b[i + 7]);
        h = v.getUint16(i + 3);
        w = v.getUint16(i + 5);
      }
      if (m === 218)
        check(w > 0 && h > 0 && len >= 8 && len === 6 + 2 * b[i + 2]);
      if (m === 235 && len >= 4 && str(i + 2, 2) === "JP") containers++;
      if (m === 226 && len >= 13 && str(i + 2, 11) === "ICC_PROFILE")
        profile = true;
      if (!original && m === 226 && len >= 6 && str(i + 2, 4) === "MPF\0")
        throw Error("Multiple images detected. Choose one still.");
      if (parts && !pixels) {
        if (m === 218) parts.push(b.subarray(i - 2));
        else if (m < 224 || m === 226 || m === 238)
          parts.push(b.subarray(i - 2, i + len));
      }
      scan = m === 218;
      if (scan) pixels++;
      i += len;
    }
    check(end && (original || i === n));
  } else if (str(0, 4) === "RIFF" && str(8, 4) === "WEBP") {
    format = "webp";
    check(v.getUint32(4, true) + 8 === n);
    let canvasW = 0,
      canvasH = 0;
    for (let i = 12; i < n;) {
      check(i + 8 <= n);
      const t = str(i, 4),
        l = v.getUint32(i + 4, true),
        d = i + 8;
      i = d + l + (l % 2);
      check(i <= n && (l % 2 === 0 || b[i - 1] === 0));
      if (["VP8 ", "VP8L", "ALPH", "ICCP"].includes(t))
        parts?.push(b.subarray(d - 8, d + l));
      if (t === "ICCP") profile = true;
      if (t === "ALPH") alpha = true;
      if (t === "VP8X") {
        check(l === 10 && d === 20);
        canvasW = 1 + (v.getUint32(d + 4, true) & 0xffffff);
        canvasH = 1 + (v.getUint32(d + 6, true) >>> 8);
        alpha = !!(b[d] & 16);
      }
      if (t === "C2PA") containers++;
      if (t === "ANIM" || t === "ANMF" || (t === "VP8X" && b[d] & 2))
        throw Error("Animated WebP is unsupported");
      if (t === "VP8 ") {
        check(
          l >= 10 && b[d + 3] === 0x9d && b[d + 4] === 1 && b[d + 5] === 0x2a,
        );
        w = v.getUint16(d + 6, true) & 16383;
        h = v.getUint16(d + 8, true) & 16383;
        pixels++;
      }
      if (t === "VP8L") {
        check(l >= 5 && b[d] === 47);
        const x = v.getUint32(d + 1, true);
        check(x >>> 29 === 0);
        alpha ||= !!(x & 0x10000000);
        w = 1 + (x & 16383);
        h = 1 + ((x >>> 14) & 16383);
        pixels++;
      }
    }
    check(pixels === 1 && (!canvasW || (canvasW === w && canvasH === h)));
  }
  check(!!(w && h && pixels));
  if (w * h > 60000000) throw Error("Image exceeds 60 megapixels");
  function contains(hint: string) {
    const c = hint.charCodeAt(0),
      second = hint.charCodeAt(1);
    for (let i = b.indexOf(c); i !== -1; i = b.indexOf(c, i + 1))
      if (b[i + 1] === second && str(i, hint.length) === hint) return true;
    return false;
  }
  const found = contains("c2pa.signature") || contains("DigitalSourceType");
  return {
    w,
    h,
    format,
    containers,
    hint: found,
    profile,
    highDepth,
    alpha,
    trailingChunks,
  };
}
