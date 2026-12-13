const textInput = document.getElementById("textInput");
const charCount = document.getElementById("charCount");
const readTime = document.getElementById("readTime");
const languageSelect = document.getElementById("languageSelect");
const voiceSelect = document.getElementById("voiceSelect");
const speedRange = document.getElementById("speedRange");
const pitchRange = document.getElementById("pitchRange");
const speedOutput = document.getElementById("speedOutput");
const pitchOutput = document.getElementById("pitchOutput");
const playButton = document.getElementById("playButton");
const stopButton = document.getElementById("stopButton");
const generateButton = document.getElementById("generateButton");
const clearButton = document.getElementById("clearButton");
const progressSlider = document.getElementById("progressSlider");
const elapsedTime = document.getElementById("elapsedTime");
const durationTime = document.getElementById("durationTime");
const toast = document.getElementById("toast");
const historySection = document.getElementById("historySection");
const historyList = document.getElementById("historyList");
const historyEmpty = document.getElementById("historyEmpty");
const readingView = document.getElementById("readingView");

let voices = [];
let utterance = null;
let progressTimer = null;
let startedAt = 0;
let estimatedDuration = 12;
let history = [];
let speechChunks = [];
let speechChunkIndex = 0;
let isSpeaking = false;
let playbackId = 0;
let elapsedBeforePause = 0;

function formatTime(seconds) {
  const safeSeconds = Math.max(0, Math.round(seconds));
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 2200);
}

function updateTextStats() {
  const text = textInput.value;
  charCount.textContent = `${text.length.toLocaleString()} / 500,000`;
  const words = countWords(text);
  const seconds = words ? Math.max(1, Math.ceil((words * 60) / (155 * Number(speedRange.value)))) : 0;
  estimatedDuration = seconds;
  readTime.textContent = words ? `~${seconds} sec` : "~0 sec";
  durationTime.textContent = formatTime(seconds);
}

function countWords(text) {
  let words = 0;
  let inWord = false;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    const whitespace = code === 0x20 || (code >= 0x09 && code <= 0x0d) || code === 0x00a0
      || (code >= 0x2000 && code <= 0x200a) || code === 0x2028 || code === 0x2029
      || code === 0x202f || code === 0x205f || code === 0x3000 || code === 0xfeff;
    if (whitespace) {
      inWord = false;
    } else if (!inWord) {
      words += 1;
      inWord = true;
    }
  }
  return words;
}

function populateVoices() {
  voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
  const language = languageSelect.value;
  const previousVoice = voiceSelect.value;
  const matchedVoices = voices.filter((voice) => voice.lang.toLowerCase().startsWith(language.slice(0, 2).toLowerCase()));

  voiceSelect.innerHTML = "";
  const available = [...(matchedVoices.length ? matchedVoices : voices)]
    .sort((a, b) => getVoicePreference(b) - getVoicePreference(a));
  if (!available.length) {
    voiceSelect.innerHTML = '<option value="">Default system voice</option>';
    return;
  }

  const recommendedVoice = available.find((voice) => /\b(natural|neural|premium|enhanced)\b/i.test(voice.name));
  available.forEach((voice, index) => {
    const option = document.createElement("option");
    option.value = String(voices.indexOf(voice));
    const labels = [];
    if (voice.default) labels.push("Default");
    if (voice === recommendedVoice) labels.push("Recommended");
    option.textContent = `${voice.name}${labels.length ? ` (${labels.join(", ")})` : ""}`;
    voiceSelect.appendChild(option);
  });
  const previousVoiceAvailable = available.some((voice) => String(voices.indexOf(voice)) === previousVoice);
  const selectedVoice = previousVoiceAvailable ? voices[Number(previousVoice)] : (recommendedVoice || available[0]);
  if (selectedVoice) voiceSelect.value = String(voices.indexOf(selectedVoice));
}

function getVoicePreference(voice) {
  if (/\b(natural|neural|premium|enhanced)\b/i.test(voice.name)) return 2;
  if (/\b(google|microsoft|apple)\b/i.test(voice.name)) return 1;
  return 0;
}

function stopSpeech(resetProgress = true) {
  if (!("speechSynthesis" in window)) return;
  playbackId += 1;
  speechChunks = [];
  speechChunkIndex = 0;
  isSpeaking = false;
  elapsedBeforePause = 0;
  window.speechSynthesis.cancel();
  window.clearInterval(progressTimer);
  playButton.classList.remove("playing");
  showTextEditor();
  if (resetProgress) setProgress(0);
}

function setProgress(percent) {
  const safePercent = Math.max(0, Math.min(100, percent));
  progressSlider.value = String(safePercent);
  progressSlider.style.setProperty("--progress", `${safePercent}%`);
  elapsedTime.textContent = formatTime((estimatedDuration * safePercent) / 100);
}

function beginProgress() {
  window.clearInterval(progressTimer);
  startedAt = Date.now();
  progressTimer = window.setInterval(() => {
    if (!window.speechSynthesis.speaking) return;
    const elapsedSeconds = elapsedBeforePause + (Date.now() - startedAt) / 1000;
    const percent = estimatedDuration ? Math.min(100, (elapsedSeconds / estimatedDuration) * 100) : 0;
    setProgress(percent);
  }, 250);
}

function speak() {
  if (!("speechSynthesis" in window)) {
    showToast("Your browser does not support speech synthesis.");
    return;
  }

  const text = textInput.value.trim();
  if (!text) {
    showToast("Please enter some text first.");
    textInput.focus();
    return;
  }

  stopSpeech(false);
  speechChunks = splitTextIntoChunks(text);
  speechChunkIndex = 0;
  isSpeaking = true;
  elapsedBeforePause = 0;
  renderReadingText(text);
  speakNextChunk(playbackId);
  addHistory(text);
}

function showTextEditor() {
  readingView.hidden = true;
  textInput.style.display = "";
  readingView.innerHTML = "";
}

function renderReadingText(text) {
  readingView.innerHTML = escapeHtml(text).replace(/\n/g, "<br>");
  readingView.hidden = false;
  textInput.style.display = "none";
}

function highlightSpokenWord(charIndex = 0) {
  if (readingView.hidden) return;

  const chunk = speechChunks[speechChunkIndex];
  if (!chunk) return;

  const text = textInput.value.trim();
  const localIndex = Math.max(0, Number(charIndex) || 0);
  const start = chunk.start + localIndex;

  let wordStart = start;
  while (wordStart > chunk.start && !/\s/.test(text[wordStart - 1])) wordStart -= 1;
  let wordEnd = start;
  while (wordEnd < chunk.end && !/\s/.test(text[wordEnd])) wordEnd += 1;

  if (wordStart >= wordEnd) return;
  const before = escapeHtml(text.slice(0, wordStart));
  const word = escapeHtml(text.slice(wordStart, wordEnd));
  const after = escapeHtml(text.slice(wordEnd)).replace(/\n/g, "<br>");
  readingView.innerHTML = `${before.replace(/\n/g, "<br>")}<mark>${word}</mark>${after}`;

  const mark = readingView.querySelector("mark");
  if (mark) mark.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function splitTextIntoChunks(text) {
  const sentenceChunks = text.match(/[^.!?]+(?:[.!?]+|$)/g) || [text];
  const chunks = [];
  let currentChunk = "";
  let currentStart = -1;
  let searchFrom = 0;

  sentenceChunks.forEach((sentence) => {
    sentence.trim().split(/\s+/).forEach((word) => {
      if (word.length > 280) {
        if (currentChunk) chunks.push(makeChunk(currentChunk));
        currentChunk = "";
        for (let offset = 0; offset < word.length; offset += 280) {
          const part = word.slice(offset, offset + 280);
          if (part.length === 280) chunks.push(makeChunk(part));
          else currentChunk = part;
        }
        return;
      }

      const candidate = currentChunk ? `${currentChunk} ${word}` : word;
      if (candidate.length > 280 && currentChunk) {
        chunks.push(makeChunk(currentChunk));
        currentChunk = word;
      } else {
        currentChunk = candidate;
      }
    });
  });

  if (currentChunk.trim()) chunks.push(makeChunk(currentChunk.trim()));

  function makeChunk(chunkText) {
    const start = text.indexOf(chunkText, searchFrom);
    const safeStart = start >= 0 ? start : Math.min(searchFrom, text.length);
    const end = start >= 0 ? start + chunkText.length : safeStart + chunkText.length;
    searchFrom = end;
    return { text: chunkText, start: safeStart, end };
  }

  return chunks;
}

function speakNextChunk(currentPlaybackId) {
  if (currentPlaybackId !== playbackId) return;
  if (!isSpeaking || speechChunkIndex >= speechChunks.length) {
    isSpeaking = false;
    window.clearInterval(progressTimer);
    playButton.classList.remove("playing");
    setProgress(100);
    showTextEditor();
    return;
  }

  const chunk = speechChunks[speechChunkIndex];
  utterance = new SpeechSynthesisUtterance(chunk.text);
  utterance.lang = languageSelect.value;
  utterance.rate = Math.min(5, Math.max(0.5, Number(speedRange.value)));
  utterance.pitch = Number(pitchRange.value);
  utterance.volume = 1;

  if (voiceSelect.value !== "") {
    const selectedVoice = voices[Number(voiceSelect.value)];
    if (selectedVoice) utterance.voice = selectedVoice;
  }

  utterance.onstart = () => {
    if (currentPlaybackId !== playbackId) return;
    playButton.classList.add("playing");
    highlightSpokenWord(0);
    if (speechChunkIndex === 0) beginProgress();
  };
  utterance.onboundary = (event) => {
    if (currentPlaybackId !== playbackId) return;
    highlightSpokenWord(event.charIndex);
  };
  utterance.onend = () => {
    if (currentPlaybackId !== playbackId) return;
    speechChunkIndex += 1;
    setProgress((speechChunkIndex / speechChunks.length) * 100);
    if (isSpeaking) speakNextChunk(currentPlaybackId);
  };
  utterance.onerror = (event) => {
    if (currentPlaybackId !== playbackId) return;
    isSpeaking = false;
    window.clearInterval(progressTimer);
    playButton.classList.remove("playing");
    showTextEditor();
    if (event.error !== "interrupted" && event.error !== "canceled") {
      showToast("Speech could not be generated.");
    }
  };

  window.speechSynthesis.speak(utterance);
}

function toggleSpeech() {
  if (!("speechSynthesis" in window)) {
    showToast("Your browser does not support speech synthesis.");
    return;
  }

  if (window.speechSynthesis.speaking) {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      playButton.classList.add("playing");
      beginProgress();
    } else {
      window.speechSynthesis.pause();
      playButton.classList.remove("playing");
      elapsedBeforePause += (Date.now() - startedAt) / 1000;
      window.clearInterval(progressTimer);
    }
  } else {
    speak();
  }
}

function addHistory(text) {
  history.unshift({ text, createdAt: new Date() });
  history = history.slice(0, 8);
  historyEmpty.hidden = true;
  historyList.innerHTML = history.map((item, index) => `
    <div class="history-item">
      <button type="button" data-history="${index}" aria-label="Play history item">▶</button>
      <p>${escapeHtml(item.text.length > 240 ? `${item.text.slice(0, 240)}…` : item.text)}</p>
      <time>${item.createdAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
    </div>
  `).join("");
}

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value;
  return element.innerHTML;
}

textInput.addEventListener("input", updateTextStats);
speedRange.addEventListener("input", () => {
  speedOutput.textContent = `${Number(speedRange.value).toFixed(1)}×`;
  updateTextStats();
});
pitchRange.addEventListener("input", () => {
  pitchOutput.textContent = Number(pitchRange.value).toFixed(1);
});
languageSelect.addEventListener("change", populateVoices);
playButton.addEventListener("click", toggleSpeech);
generateButton.addEventListener("click", speak);
stopButton.addEventListener("click", () => stopSpeech(true));
clearButton.addEventListener("click", () => {
  stopSpeech(true);
  textInput.value = "";
  updateTextStats();
  textInput.focus();
});

progressSlider.addEventListener("input", () => {
  setProgress(Number(progressSlider.value));
});

if (document.documentElement.classList.contains("dark")) {
  document.body.classList.add("dark");
}

document.getElementById("themeButton").addEventListener("click", () => {
  const darkMode = document.body.classList.toggle("dark");
  document.documentElement.classList.toggle("dark", darkMode);
  localStorage.setItem("voxa-theme", darkMode ? "dark" : "light");
});

document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((nav) => nav.classList.remove("active"));
    item.classList.add("active");
    if (item.dataset.view === "history") {
      historySection.hidden = false;
      historySection.scrollIntoView({ behavior: "smooth" });
    } else if (item.dataset.view === "studio") {
      historySection.hidden = true;
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      showToast(`${item.textContent.trim()} is coming soon.`);
    }
  });
});

historyList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-history]");
  if (!button) return;
  const item = history[Number(button.dataset.history)];
  if (!item) return;
  textInput.value = item.text;
  updateTextStats();
  speak();
});

if ("speechSynthesis" in window) {
  populateVoices();
  window.speechSynthesis.onvoiceschanged = populateVoices;
}

updateTextStats();
