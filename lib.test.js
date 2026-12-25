import assert from "node:assert/strict";
import test from "node:test";
import { joinTakes, markNames, parseNames, spokenText, splitLines, srtFile, trimSilence, wavFile } from "./lib.js";

const name = (written, native, on = true) => ({ written, native, on });

test("splits sentences and paragraphs, but not after a title or initial", () => {
  assert.deepEqual(splitLines("Dr. Sato left. J. Li stayed!\nWhy?"), ["Dr. Sato left.", "J. Li stayed!", "Why?"]);
});

test("replaces whole names, longest first, and keeps possessives", () => {
  const names = [name("Fatima", "فاطمة"), name("Fatima al-Fihri", "فاطمة الفهرية"), name("Li", "李")];
  assert.equal(spokenText("Fatima al-Fihri's friend Li met Fatima in Lima.", names), "فاطمة الفهرية's friend 李 met فاطمة in Lima.");
});

test("leaves unticked and empty names alone, and names with regex characters are literal", () => {
  assert.equal(spokenText("Fez and Kyoto", [name("Fez", "فاس", false), name("Kyoto", " ")]), "Fez and Kyoto");
  assert.equal(markNames("A (b) c", [name("(b)", "x")]).length, 3);
});

test("reads fenced JSON and drops names that are not in the script", () => {
  const reply = '```json\n{"names":[{"written":"Kyoto","native":"京都","lang":"ja"},{"written":"Osaka","native":"大阪"},{"written":"Kyoto","native":"京"}]}\n```';
  assert.deepEqual(parseNames(reply, "In Kyoto").map((n) => n.native), ["京都"]);
  const bracketed = JSON.stringify({ names: [{ written: "Kyoto.", native: "京都（きょうと）", lang: "ja" }] });
  assert.equal(parseNames(bracketed, "In Kyoto.")[0].native, "京都");
  assert.equal(parseNames(bracketed, "In Kyoto.")[0].written, "Kyoto");
  assert.throws(() => parseNames("sorry", "x"), /could not be read/);
});

test("captions stay in English and follow the audio", () => {
  const { audio, times } = joinTakes([new Float32Array(100), new Float32Array(50)], 100, 0.5);
  assert.equal(audio.length, 200);
  assert.equal(srtFile(["In Kyoto.", "Yes."], times), "1\n00:00:00,000 --> 00:00:01,000\nIn Kyoto.\n\n2\n00:00:01,500 --> 00:00:02,000\nYes.\n");
  assert.equal(srtFile(["one two three"], [{ start: 0, end: 1 }], 7).match(/-->/g).length, 2);
});

test("trims silence and writes a valid WAV header", () => {
  const samples = new Float32Array(1000);
  samples[500] = 1;
  assert.equal(trimSilence(samples, 1000).length, 81);
  const wav = Buffer.from(wavFile(samples, 24000));
  assert.equal(wav.length, 2044);
  assert.equal(wav.toString("latin1", 0, 4) + wav.toString("latin1", 8, 16), "RIFFWAVEfmt ");
  assert.equal(wav.readInt16LE(44 + 1000), 32767);
});
