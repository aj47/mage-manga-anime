import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, toSrt, zip } from "../lib/export";

test("subtitles export as a SubRip file", () => {
  const srt = toSrt([
    { from: 0.15, to: 4.6, text: "Little runner... the storm takes everything tonight." },
    { from: 3723.004, to: 3725, text: "Not this letter." },
  ]);
  assert.equal(
    srt,
    "1\n00:00:00,150 --> 00:00:04,600\nLittle runner... the storm takes everything tonight.\n\n2\n01:02:03,004 --> 01:02:05,000\nNot this letter.\n",
  );
});

test("the zip opens in a standard reader with every file intact", (t) => {
  assert.equal(crc32(new TextEncoder().encode("hello")), 0x3610a686);
  const big = Uint8Array.from({ length: 70000 }, (_, i) => (i * 31) % 251);
  const files = [
    { name: "page.png", data: big },
    { name: "panels/panel-1.png", data: new Uint8Array([1, 2, 3]) },
    { name: "物語.json", data: new TextEncoder().encode('{"title":"嵐"}') },
    { name: "empty.txt", data: new Uint8Array() },
  ];
  const archive = Buffer.concat(zip(files));
  // The directory at the end lists every file.
  assert.equal(archive.readUInt32LE(archive.length - 22), 0x06054b50);
  assert.equal(archive.readUInt16LE(archive.length - 12), files.length);

  const dir = mkdtempSync(join(tmpdir(), "koma-zip-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "out.zip"), archive);
  try {
    // Python's reader checks every file's checksum as it extracts.
    execFileSync("python3", ["-c", "import zipfile; z = zipfile.ZipFile('out.zip'); assert z.testzip() is None; z.extractall('out')"], {
      cwd: dir,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return t.skip("python3 is not installed");
    throw error;
  }
  assert.deepEqual(readFileSync(join(dir, "out/page.png")), Buffer.from(big));
  assert.deepEqual([...readFileSync(join(dir, "out/panels/panel-1.png"))], [1, 2, 3]);
  assert.equal(readFileSync(join(dir, "out/物語.json"), "utf8"), '{"title":"嵐"}');
  assert.equal(readFileSync(join(dir, "out/empty.txt")).length, 0);
});
