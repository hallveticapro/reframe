type Box = { kind: string; data: number; end: number };
export function heif(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (i: number) => view.getUint32(i);
  const u16 = (i: number) => view.getUint16(i);
  const text = (i: number) => String.fromCharCode(...bytes.subarray(i, i + 4));
  function require(ok: unknown): asserts ok {
    if (!ok)
      throw Error(
        "This HEIF file is incomplete. Choose the unmodified camera original.",
      );
  }
  function boxes(i: number, end: number) {
    const out: Box[] = [];
    while (i < end) {
      require(i + 8 <= end && out.length < 8192);
      const size = u32(i),
        kind = text(i + 4);
      const data = i + (size === 1 ? 16 : 8);
      require(data <= end);
      const next =
        size === 0
          ? end
          : i + (size === 1 ? Number(view.getBigUint64(i + 8)) : size);
      require(next >= data && next <= end);
      out.push({ kind, data, end: next });
      i = next;
    }
    return out;
  }
  const top = boxes(0, bytes.length);
  const type = top[0],
    meta = top.find((b) => b.kind === "meta");
  require(
    meta &&
      meta.data + 4 <= meta.end &&
      type.kind === "ftyp" &&
      type.data + 8 <= type.end &&
      (type.end - type.data) % 4 === 0 &&
      type.end <= 1024,
  );
  const brands = [text(type.data)];
  for (let i = type.data + 8; i + 4 <= type.end; i += 4) brands.push(text(i));
  if (
    brands.some((b) => b === "avif" || b === "avis") ||
    !brands.some((b) => /^(hei[csxm]|hev[cxms]|mif1|msf1)$/.test(b))
  )
    throw Error("Use a HEIC, HEIF, TIFF, JPEG, PNG or WebP original.");
  const list = boxes(meta.data + 4, meta.end);
  const item = list.find((b) => b.kind === "pitm"),
    props = list.find((b) => b.kind === "iprp");
  require(
    item &&
      props &&
      [...top, ...list].some(
        (b) => ["mdat", "idat"].includes(b.kind) && b.data < b.end,
      ),
  );
  require(item.data + 6 <= item.end);
  const version = bytes[item.data];
  require(version <= 1 && item.data + (version ? 8 : 6) === item.end);
  const primary = version ? u32(item.data + 4) : u16(item.data + 4);
  const properties = boxes(props.data, props.end);
  const collection = properties.find((b) => b.kind === "ipco");
  require(collection);
  const values = boxes(collection.data, collection.end);
  const format =
    brands.includes("heic") || brands.includes("heix") ? "heic" : "heif";
  let w = 0,
    h = 0,
    rotated = false;
  for (const map of properties.filter((b) => b.kind === "ipma")) {
    require(map.data + 8 <= map.end && bytes[map.data] <= 1);
    const largeId = bytes[map.data] > 0,
      largeIndex = !!(bytes[map.data + 3] & 1);
    const count = u32(map.data + 4);
    require(count < 65536);
    let i = map.data + 8;
    for (let j = 0; j < count; j++) {
      require(i + (largeId ? 5 : 3) <= map.end);
      const id = largeId ? u32(i) : u16(i);
      i += largeId ? 4 : 2;
      const length = bytes[i++];
      require(i + length * (largeIndex ? 2 : 1) <= map.end);
      for (let a = 0; a < length; a++) {
        const index = largeIndex ? u16(i) & 32767 : bytes[i] & 127;
        i += largeIndex ? 2 : 1;
        if (id !== primary || !index) continue;
        const box = values[index - 1];
        require(box);
        if (box.kind === "ispe") {
          require(box.data + 12 <= box.end);
          w = u32(box.data + 4);
          h = u32(box.data + 8);
        }
        if (box.kind === "irot") {
          require(box.data < box.end);
          rotated = !!(bytes[box.data] & 1);
        }
      }
    }
    require(i === map.end);
  }
  require(!!w && !!h);
  if (w * h > 60000000) throw Error("The original exceeds 60 megapixels.");
  return { format, w: rotated ? h : w, h: rotated ? w : h };
}
export function webpMetadata(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let exif: Uint8Array | undefined, xmp: Uint8Array | undefined;
  for (let i = 12; i + 8 <= bytes.length;) {
    const kind = String.fromCharCode(...bytes.subarray(i, i + 4));
    const n = view.getUint32(i + 4, true);
    if (kind === "EXIF") {
      const start =
        String.fromCharCode(...bytes.subarray(i + 8, i + 14)) === "Exif\0\0"
          ? i + 14
          : i + 8;
      exif = bytes.slice(start, i + 8 + n);
    }
    if (kind === "XMP ") xmp = bytes.slice(i + 8, i + 8 + n);
    i += 8 + n + (n % 2);
  }
  return { exif, xmp };
}
