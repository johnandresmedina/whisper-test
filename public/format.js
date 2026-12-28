// Shared by the page and the tests. Segments are { start, end, text }, times in ms.
const pad = (n, width = 2) => String(n).padStart(width, "0");

const split = (ms) => {
  const total = Math.max(0, Math.round(ms));
  return {
    h: Math.floor(total / 3600000),
    m: Math.floor(total / 60000) % 60,
    s: Math.floor(total / 1000) % 60,
    ms: total % 1000,
  };
};

function clock(ms) {
  const t = split(ms);
  return t.h ? `${t.h}:${pad(t.m)}:${pad(t.s)}` : `${t.m}:${pad(t.s)}`;
}

function srtTime(ms) {
  const t = split(ms);
  return `${pad(t.h)}:${pad(t.m)}:${pad(t.s)},${pad(t.ms, 3)}`;
}

const spoken = (segments) =>
  segments
    .map((s) => ({ ...s, text: s.text.replace(/\s+/g, " ").trim() }))
    .filter((s) => s.text);

function toTxt(segments) {
  return spoken(segments)
    .map((s) => `${s.text}\n`)
    .join("");
}

function toSrt(segments) {
  return spoken(segments)
    .map(
      (s, i) =>
        `${i + 1}\n${srtTime(s.start)} --> ${srtTime(s.end)}\n${s.text}\n`,
    )
    .join("\n");
}

export { clock, toTxt, toSrt };
