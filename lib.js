// Pure text and audio helpers. No DOM and no network, so Node can test them.

const ABBREVIATION = /(?:^|[\s(])(?:Dr|Mr|Mrs|Ms|St|Prof|Sr|Jr|vs|[A-Z])\.\s*$/u;

export function splitLines(script) {
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  const lines = [];
  for (const paragraph of script.split(/\n+/)) {
    let line = "";
    for (const { segment } of segmenter.segment(paragraph)) {
      line += segment;
      if (ABBREVIATION.test(line)) continue;
      if (line.trim()) lines.push(line.trim());
      line = "";
    }
    if (line.trim()) lines.push(line.trim());
  }
  return lines;
}

// Splits a line into [{ text, name? }], matching whole names, longest first.
export function markNames(line, names) {
  const active = names
    .filter((n) => n.on && n.written.trim() && n.native.trim())
    .sort((a, b) => b.written.trim().length - a.written.trim().length);
  if (!active.length) return [{ text: line }];
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${active.map((n) => escape(n.written.trim())).join("|")})(?![\\p{L}\\p{N}])`,
    "gu",
  );
  const parts = [];
  let end = 0;
  for (const match of line.matchAll(pattern)) {
    if (match.index > end) parts.push({ text: line.slice(end, match.index) });
    parts.push({ text: match[0], name: active.find((n) => n.written.trim() === match[0]) });
    end = match.index + match[0].length;
  }
  if (end < line.length) parts.push({ text: line.slice(end) });
  return parts;
}

export const spokenText = (line, names) =>
  markNames(line, names).map((p) => (p.name ? p.name.native.trim() : p.text)).join("");

// Models sometimes wrap JSON in prose or a code fence. Keep only names that are in the script.
export function parseNames(reply, script) {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("The model's answer could not be read. Try again.");
  let data;
  try {
    data = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error("The model's answer could not be read. Try again.");
  }
  const text = (v) => (typeof v === "string" ? v.trim() : "");
  const seen = new Set();
  return (Array.isArray(data.names) ? data.names : [])
    .map((n) => ({
      written: text(n?.written).replace(/[.,;:!?]+$/, ""),
      // Models sometimes add the reading in brackets, and the voice would then say the name twice.
      native: text(n?.native).replace(/\s*[(（\[【][^)）\]】]*[)）\]】]/g, "").trim(),
      lang: /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(text(n?.lang)) ? text(n.lang) : "",
      language: text(n?.language),
      who: text(n?.who),
      on: true,
    }))
    .filter((n) => {
      if (!n.written || !n.native || n.native === n.written) return false;
      if (seen.has(n.written) || !script.includes(n.written)) return false;
      return seen.add(n.written);
    });
}

// Cuts silence from both ends, leaving a little room so words are not clipped.
export function trimSilence(samples, rate, threshold = 0.006) {
  let from = 0;
  let to = samples.length;
  while (from < to && Math.abs(samples[from]) < threshold) from++;
  while (to > from && Math.abs(samples[to - 1]) < threshold) to--;
  if (from === to) return samples;
  const room = Math.round(rate * 0.04);
  return samples.slice(Math.max(0, from - room), Math.min(samples.length, to + room));
}

export function joinTakes(takes, rate, gap) {
  const pause = Math.round(rate * gap);
  const total = takes.reduce((sum, t) => sum + t.length, 0) + pause * Math.max(0, takes.length - 1);
  const audio = new Float32Array(total);
  const times = [];
  let at = 0;
  for (const take of takes) {
    audio.set(take, at);
    times.push({ start: at / rate, end: (at + take.length) / rate });
    at += take.length + pause;
  }
  return { audio, times };
}

export function wavFile(samples, rate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const ascii = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  ascii(36, "data"); view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return view.buffer;
}

const stamp = (seconds) => {
  const ms = Math.round(seconds * 1000);
  const pad = (n, size = 2) => String(n).padStart(size, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};

// Long lines become several cues, timed by their share of the line's characters.
export function srtFile(lines, times, limit = 80) {
  const cues = [];
  lines.forEach((line, i) => {
    const chunks = [""];
    for (const word of line.split(/\s+/)) {
      const last = chunks.at(-1);
      if (last && last.length + word.length + 1 > limit) chunks.push(word);
      else chunks[chunks.length - 1] = last ? `${last} ${word}` : word;
    }
    const size = chunks.reduce((sum, c) => sum + c.length, 0);
    const { start, end } = times[i];
    let at = start;
    for (const chunk of chunks) {
      const next = at + ((end - start) * chunk.length) / size;
      cues.push(`${cues.length + 1}\n${stamp(at)} --> ${stamp(next)}\n${chunk}\n`);
      at = next;
    }
  });
  return cues.join("\n");
}
