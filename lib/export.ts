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
