import type { Cue } from "./subtitles";

/** "00:00:04,600": the timestamp format of a SubRip file. */
function stamp(seconds: number) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const part = (value: number, width = 2) => String(value).padStart(width, "0");
  return `${part(Math.floor(ms / 3600000))}:${part(Math.floor(ms / 60000) % 60)}:${part(Math.floor(ms / 1000) % 60)},${part(ms % 1000, 3)}`;
}

/** The film's subtitles as a SubRip (.srt) file, which editors and video sites accept. */
export function toSrt(cues: Cue[]) {
  return cues.map((cue, i) => `${i + 1}\n${stamp(cue.from)} --> ${stamp(cue.to)}\n${cue.text}\n`).join("\n");
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** The checksum a zip file records for each of its files. */
export function crc32(data: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Packs files into one zip, as the list of byte chunks to hand to a Blob. Nothing is
 * compressed: pictures and films already are, so storing them is as small and far quicker,
 * and it keeps a zip library out of the app. Files and the archive must each be under 4 GB.
 */
export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array[] {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;
    // Shared by the file's own header and its entry in the directory at the end.
    const common = (view: DataView, at: number) => {
      view.setUint16(at, 20, true); // version needed: 2.0
      view.setUint16(at + 2, 0x0800, true); // names are UTF-8
      view.setUint16(at + 4, 0, true); // stored, not compressed
      view.setUint16(at + 6, 0, true); // time
      view.setUint16(at + 8, 0x21, true); // date: 1980-01-01, the format's zero
      view.setUint32(at + 10, crc, true);
      view.setUint32(at + 14, size, true);
      view.setUint32(at + 18, size, true);
      view.setUint16(at + 22, name.length, true);
    };
    const local = new Uint8Array(30 + name.length);
    const header = new DataView(local.buffer);
    header.setUint32(0, 0x04034b50, true);
    common(header, 4);
    local.set(name, 30);
    const entry = new Uint8Array(46 + name.length);
    const listed = new DataView(entry.buffer);
    listed.setUint32(0, 0x02014b50, true);
    listed.setUint16(4, 20, true); // made by: 2.0
    common(listed, 6);
    listed.setUint32(42, offset, true);
    entry.set(name, 46);
    chunks.push(local, file.data);
    directory.push(entry);
    offset += local.length + size;
  }
  const end = new Uint8Array(22);
  const tail = new DataView(end.buffer);
  tail.setUint32(0, 0x06054b50, true);
  tail.setUint16(8, files.length, true);
  tail.setUint16(10, files.length, true);
  tail.setUint32(12, directory.reduce((sum, entry) => sum + entry.length, 0), true);
  tail.setUint32(16, offset, true);
  return [...chunks, ...directory, end];
}

/** The size and colour layout of a JPEG, read from its header, or null if the bytes are not one. */
export function jpegInfo(data: Uint8Array) {
  if (data[0] !== 0xff || data[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1];
    // Markers that stand alone, with no length after them.
    if (marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += marker === 0xff ? 1 : 2;
      continue;
    }
    const length = (data[at + 2] << 8) | data[at + 3];
    // The frame header: every "start of frame" kind, which the table and arithmetic markers among them are not.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
      return { height: (data[at + 5] << 8) | data[at + 6], width: (data[at + 7] << 8) | data[at + 8], components: data[at + 9] };
    at += 2 + length;
  }
  return null;
}

/**
 * A PDF with one JPEG to a page, as the byte chunks to hand to a Blob. A JPEG goes into a
 * PDF as it is, so the pages keep their full quality and no PDF library is needed. Every
 * page is as wide as A4 and as tall as its picture makes it.
 */
export function pdf(images: { data: Uint8Array; width: number; height: number; components?: number }[], title = ""): Uint8Array[] {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let at = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    chunks.push(bytes);
    at += bytes.length;
  };
  const object = (n: number, body: string, stream?: Uint8Array) => {
    offsets[n] = at;
    push(`${n} 0 obj\n${body}\n`);
    if (stream) {
      push("stream\n");
      push(stream);
      push("\nendstream\n");
    }
    push("endobj\n");
  };
  push("%PDF-1.4\n");
  // Four high bytes in a comment tell readers the file holds binary data.
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const width = 595.28;
  const info = 3 + images.length * 3;
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  images.forEach((image, i) => {
    const page = 3 + i * 3;
    const height = Number(((width * image.height) / image.width).toFixed(2));
    const draw = encoder.encode(`q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`);
    const colour = image.components === 1 ? "/DeviceGray" : image.components === 4 ? "/DeviceCMYK" : "/DeviceRGB";
    object(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`);
    object(page + 1, `<< /Length ${draw.length} >>`, draw);
    object(
      page + 2,
      `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace ${colour} /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.data.length} >>`,
      image.data,
    );
  });
  // A title in plain ASCII, with the characters a PDF string treats specially escaped.
  const plain = title.replace(/[^\x20-\x7e]/g, "").replace(/([\\()])/g, "\\$1");
  object(info, `<< /Title (${plain}) /Creator (Koma) >>`);
  const xref = at;
  push(`xref\n0 ${info + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`);
  push(`trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return chunks;
}
