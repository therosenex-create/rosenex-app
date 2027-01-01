import assert from "node:assert/strict";
import test from "node:test";
import { isPlayableMedia, mediaKind } from "./media.ts";

test("media kind follows the stored file name", () => {
  assert.equal(mediaKind("site-photo.JPG"), "image");
  assert.equal(mediaKind("toolbox-talk.mp4"), "video");
  assert.equal(mediaKind("orientation.m4a"), "audio");
  assert.equal(mediaKind("site.HEIC"), "heic");
  assert.equal(mediaKind("license.pdf"), "document");
  assert.equal(mediaKind(null), "document");
});

test("only image, video, and audio files are playable", () => {
  assert.equal(isPlayableMedia("walkthrough.webm"), true);
  assert.equal(isPlayableMedia("notes.pdf"), false);
});
