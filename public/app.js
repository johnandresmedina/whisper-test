import { clock, toSrt, toTxt } from "./format.js";

const $ = (id) => document.getElementById(id);
const audio = $("audio");
const page = document.body;

let source = null; // { blob, name }
let segments = [];
let peaks = [];
let duration = 0; // ms
let progress = 0; // 0 to 1, how much has been transcribed
let playable = false;
let edited = false;
let job = null; // AbortController while transcribing
let recording = null; // { recorder, stream, timer, keep }

const setState = (state) => {
  page.dataset.state = state;
};
const setStatus = (text) => {
  if ($("status").textContent !== text) $("status").textContent = text;
};

function showError(message) {
  $("error").textContent = message ?? "";
  $("error").hidden = !message;
}

const okToReplace = () =>
  !edited || confirm("Replace this transcript? Your edits will be lost.");

// Settings

async function loadOptions() {
  const { languages, qualities } = await (await fetch("/api/options")).json();
  const language = $("language").value || localStorage.language || "auto";
  const quality = $("quality").value || localStorage.quality || "balanced";
  $("language").replaceChildren(
    ...languages.map(([id, label]) => new Option(label, id)),
  );
  $("quality").replaceChildren(
    ...qualities.map(
      (q) =>
        new Option(
          q.ready ? q.label : `${q.label} (${q.megabytes} MB download)`,
          q.id,
        ),
    ),
  );
  $("language").value = language;
  $("quality").value = quality;
}
for (const id of ["language", "quality"])
  $(id).onchange = () => {
    localStorage[id] = $(id).value;
  };

// Transcribing

async function transcribe() {
  job = new AbortController();
  const { signal } = job;
  segments = [];
  edited = false;
  progress = 0;
  showError();
  renderLines();
  setState("working");
  setStatus("Reading the file…");
  updateControls();
  let finished = false;
  try {
    const query = new URLSearchParams({
      language: $("language").value,
      quality: $("quality").value,
    });
    const res = await fetch(`/api/transcribe?${query}`, {
      method: "POST",
      body: source.blob,
      signal,
    });
    if (!res.ok) throw new Error((await res.json()).message);
    for await (const event of readEvents(res.body)) {
      if (event.type === "progress") {
        if (event.stage === "download")
          setStatus(
            `Downloading the speech model, first time only: ${event.percent}%`,
          );
        else {
          progress = event.percent / 100;
          setStatus(
            event.percent ? `Transcribing: ${event.percent}%` : "Transcribing…",
          );
        }
      } else if (event.type === "audio") {
        ({ peaks, duration } = event);
      } else if (event.type === "error") {
        throw new Error(event.message);
      } else if (event.type === "result") {
        finished = true;
        segments = event.segments;
        setStatus(
          segments.length
            ? `${clock(duration)} transcribed${event.language ? ` in ${event.language}` : ""}. Click any line to edit it.`
            : "No speech found in this recording.",
        );
      }
      drawWave();
    }
    if (!finished)
      throw new Error(
        "The connection to the app was lost. Check that it’s still running, then try again.",
      );
  } catch (err) {
    if (signal.aborted) setStatus("Cancelled.");
    else {
      setStatus("Not transcribed.");
      showError(
        err instanceof TypeError
          ? "Can’t reach the app. Check that it’s still running in Terminal, then try again."
          : err.message,
      );
    }
  } finally {
    job = null;
    progress = 1;
    setState("ready");
    renderLines();
    updateControls();
    drawWave();
    loadOptions().catch(() => {});
  }
}

async function* readEvents(stream) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop();
    for (const line of lines) if (line) yield JSON.parse(line);
  }
}

function open(blob, name) {
  source = { blob, name };
  peaks = [];
  duration = 0;
  playable = false;
  audio.pause();
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.src = URL.createObjectURL(blob);
  $("name").textContent = name;
  $("name").title = name;
  transcribe();
}

function pick(file) {
  if (!file || job || recording || !okToReplace()) return;
  if (!file.size) return showError("That file is empty.");
  open(file, file.name);
}

// Transcript

function renderLines() {
  $("result").hidden = !segments.length;
  $("lines").replaceChildren(
    ...segments.map((segment) => {
      const li = document.createElement("li");
      const time = document.createElement("button");
      time.type = "button";
      time.className = "time";
      time.textContent = clock(segment.start);
      time.setAttribute("aria-label", `Play from ${clock(segment.start)}`);
      time.onclick = () => {
        audio.currentTime = segment.start / 1000;
        audio.play();
      };
      const text = document.createElement("div");
      text.className = "text";
      text.contentEditable = "plaintext-only";
      text.spellcheck = true;
      text.setAttribute("role", "textbox");
      text.setAttribute("aria-label", `Text at ${clock(segment.start)}`);
      text.textContent = segment.text;
      text.oninput = () => {
        segment.text = text.textContent;
        edited = true;
      };
      text.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          text.blur();
        }
      };
      li.append(time, text);
      return li;
    }),
  );
}

function updateControls() {
  $("again").hidden = !source || Boolean(job);
  $("language").disabled = $("quality").disabled = Boolean(job);
  $("play").disabled = $("seek").disabled = !playable;
  for (const button of document.querySelectorAll(".time"))
    button.disabled = !playable;
}

// Waveform and playback

function drawWave() {
  const canvas = $("wave");
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width) return;
  const scale = devicePixelRatio || 1;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  const count = Math.floor(width / 5);
  const played = job
    ? progress
    : duration
      ? (audio.currentTime * 1000) / duration
      : 0;
  for (let i = 0; i < count; i++) {
    const from = Math.floor((i / count) * peaks.length);
    const to = Math.max(from + 1, Math.floor(((i + 1) / count) * peaks.length));
    const level = Math.max(0, ...peaks.slice(from, to));
    const bar = Math.max(3, level * height);
    ctx.fillStyle = (i + 0.5) / count <= played ? "#ffd84d" : "#8fabc6";
    ctx.fillRect(i * 5, (height - bar) / 2, 3, bar);
  }
}

function followPlayback() {
  const now = audio.currentTime * 1000;
  if (duration) $("seek").value = Math.round((now / duration) * 1000);
  $("seek").setAttribute("aria-valuetext", clock(now));
  const active =
    audio.paused && !now
      ? -1
      : segments.findIndex((s) => now >= s.start && now < s.end);
  [...$("lines").children].forEach((li, i) =>
    li.classList.toggle("current", i === active),
  );
  drawWave();
}

audio.onloadedmetadata = () => {
  playable = true;
  // Browser recordings don't store their length; seeking far ahead makes the browser work it out.
  if (audio.duration === Infinity) {
    audio.ondurationchange = () => {
      if (audio.duration === Infinity) return;
      audio.ondurationchange = null;
      audio.currentTime = 0;
    };
    audio.currentTime = 1e7;
  }
  updateControls();
};
audio.onerror = () => {
  playable = false;
  $("play").title = "This browser can’t play this format";
  updateControls();
};
audio.ontimeupdate = audio.onseeked = followPlayback;
audio.onplay = audio.onpause = () => {
  $("play").classList.toggle("playing", !audio.paused);
  $("play").setAttribute("aria-label", audio.paused ? "Play" : "Pause");
};
$("play").onclick = () => (audio.paused ? audio.play() : audio.pause());
$("seek").oninput = () => {
  audio.currentTime = ($("seek").value / 1000) * (duration / 1000);
};
new ResizeObserver(drawWave).observe($("wave"));

// Recording

async function startRecording() {
  showError();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    return showError(
      err.name === "NotFoundError"
        ? "No microphone found. Connect one and try again."
        : "The microphone is blocked. Allow it for this page in your browser, then try again.",
    );
  }
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  const started = Date.now();
  const tick = () => {
    $("timer").textContent = clock(Date.now() - started);
  };
  recording = { recorder, keep: false, timer: setInterval(tick, 250) };
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onstop = () => {
    const { keep, timer } = recording;
    clearInterval(timer);
    stream.getTracks().forEach((track) => track.stop());
    recording = null;
    if (!keep) return setState("idle");
    const when = new Date(started).toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short",
    });
    open(new Blob(chunks, { type: recorder.mimeType }), `Recording, ${when}`);
  };
  recorder.start(1000);
  tick();
  setState("recording");
}

function stopRecording(keep) {
  if (!recording || recording.recorder.state === "inactive") return;
  recording.keep = keep;
  recording.recorder.stop();
}

// Buttons, drag and drop

function save(text, extension) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  link.download = `${source.name.replace(/\.[^.]+$/, "").replace(/[/:]/g, ".")}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  edited = false;
}

$("choose").onclick = () => $("file").click();
$("file").onchange = () => {
  pick($("file").files[0]);
  $("file").value = "";
};
$("record").onclick = startRecording;
$("stop").onclick = () => stopRecording(true);
$("discard").onclick = () => stopRecording(false);
$("cancel").onclick = () => job?.abort();
$("again").onclick = () => {
  if (okToReplace()) transcribe();
};
$("new").onclick = () => {
  if (!okToReplace()) return;
  audio.pause();
  source = null;
  segments = [];
  edited = false;
  showError();
  renderLines();
  updateControls();
  setState("idle");
};
$("txt").onclick = () => save(toTxt(segments), "txt");
$("srt").onclick = () => save(toSrt(segments), "srt");
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(toTxt(segments));
    $("copy").textContent = "Copied";
    setTimeout(() => {
      $("copy").textContent = "Copy text";
    }, 1500);
  } catch {
    showError("The text couldn’t be copied. Download it as .txt instead.");
  }
};

const hasFile = (e) => e.dataTransfer?.types.includes("Files");
addEventListener("dragover", (e) => {
  if (hasFile(e)) {
    e.preventDefault();
    page.classList.add("dragging");
  }
});
addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) page.classList.remove("dragging");
});
addEventListener("drop", (e) => {
  if (!hasFile(e)) return;
  e.preventDefault();
  page.classList.remove("dragging");
  pick(e.dataTransfer.files[0]);
});
addEventListener("beforeunload", (e) => {
  if (edited || recording) e.preventDefault();
});

updateControls();
loadOptions().catch(() =>
  showError(
    "Can’t reach the app. Check that it’s still running in Terminal, then reload.",
  ),
);
