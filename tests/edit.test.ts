import { test } from "node:test";
import assert from "node:assert/strict";
import { editModel } from "../lib/models";
import { twoByThree } from "../lib/edit";

test("a GPT Image page is padded to the exact 2:3 canvas Nano Banana returns", () => {
  assert.deepEqual(twoByThree(1664, 2432), { width: 1664, height: 2496 });
});

test("an exact 2:3 page keeps its size, so chained edits are never padded twice", () => {
  assert.deepEqual(twoByThree(1664, 2496), { width: 1664, height: 2496 });
});

test("a page taller than 2:3 is padded at the sides", () => {
  const { width, height } = twoByThree(1600, 2500);
  assert.equal(width * 3, height * 2);
  assert.ok(width >= 1600 && height >= 2500);
});

test("edits use Nano Banana 3 at minimal thinking on a 2:3 canvas", () => {
  const { architecture, params } = editModel();
  assert.equal(architecture, "nano_banana_v2");
  assert.equal(params.model_id, "nano-banana-v3");
  assert.equal(params.aspect_ratio, "2:3");
  assert.equal(params.thinking_level, "minimal");
});
