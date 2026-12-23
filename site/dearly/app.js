const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const STORAGE_KEY = "dearly-drafts-v1";
const MODEL_ID = "Llama-3.2-1B-Instruct-q4f16_1-MLC";
let selectedTheme = "celestial";
let themeWasChosen = false;
let currentDraft = null;
let localEngine = null;
let localEngineLoading = false;
let toastTimer = null;
let selectedFormat = "letter";
let voiceRecorder = null;
let voiceStream = null;
let voiceTimeout = null;
let activeDictation = null;

const themeNames = {
  celestial: "Celestial",
  garden: "Garden",
  sunset: "Golden hour",
  cinema: "After hours"
};

const formatNames = {
  letter: "Cinematic letter",
  museum: "Memory museum",
  soundtrack: "Soundtrack postcard",
  reasons: "Little reasons",
  surprise: "A little surprise"
};
const formatDescriptions = {
  letter: "A warm, cinematic letter with a gentle reveal and room for favorite memories.",
  museum: "A photo and three treasured moments, arranged like a small private exhibition.",
  soundtrack: "A personal note paired with a song link that means something to both of you.",
  reasons: "Three favorite reasons, each tucked away until they choose to open it.",
  surprise: "A question only the two of you know, followed by a hidden note."
};
const formatHeadings = {
  letter: { eyebrow: "LITTLE THINGS, ALWAYS", title: "The moments I keep." },
  museum: { eyebrow: "A SMALL MUSEUM OF US", title: "The moments we made." },
  soundtrack: { eyebrow: "A SONG WITH A STORY", title: "This one sounds like us." },
  reasons: { eyebrow: "THREE LITTLE REASONS", title: "Open these when you need." },
  surprise: { eyebrow: "THE THINGS ONLY WE KNOW", title: "A little question for you." }
};
const formatTaglines = {
  letter: "A little corner of the world, made to remind you how loved you are.",
  museum: "A small collection of the moments I want to keep with you.",
  soundtrack: "One little note, with a song that always brings me back to us.",
  reasons: "A few small truths, waiting whenever you need to hear them.",
  surprise: "There is one little thing tucked away here, just for you."
};

const $prompt = $("#prompt");
const $recipient = $("#recipient");
const $occasion = $("#occasion");
const $signature = $("#signature");
const $mood = $("#mood");
const $create = $("#create-button");
const $editorModal = $("#editor-modal");
const $savedModal = $("#saved-modal");
const $letterEdit = $("#letter-edit");
const $preview = $("#generated-preview");
const $error = $("#form-error");
const $install = $("#install-app");
let deferredInstallPrompt = null;
let editorReturnFocus = null;
let savedReturnFocus = null;

function safeText(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function shortSlug(value) {
  const slug = String(value || "little-world")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return slug || "little-world";
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function setFormat(format) {
  selectedFormat = formatNames[format] ? format : "letter";
  $(".experience-option").forEach((button) => {
    const active = button.dataset.format === selectedFormat;
    button.classList.toggle("selected", active);
    button.setAttribute("aria-checked", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  $("#format-description").textContent = formatDescriptions[selectedFormat];
}

function syncFormatFields(format) {
  $("#editor-format").value = formatNames[format] ? format : "letter";
  $("#track-fields").hidden = format !== "soundtrack";
  $("#surprise-fields").hidden = format !== "surprise";
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2600);
}

function readDrafts() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeDrafts(drafts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts.slice(0, 12)));
    updateDraftCount();
    return true;
  } catch {
    showToast("Your browser is low on storage. Try removing a photo.");
    return false;
  }
}

function updateDraftCount() {
  $("#draft-count").textContent = String(readDrafts().length);
}

function setTheme(theme) {
  selectedTheme = themeNames[theme] ? theme : "celestial";
  $$(".theme-option").forEach((button) => {
    const active = button.dataset.theme === selectedTheme;
    button.classList.toggle("selected", active);
    button.setAttribute("aria-checked", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  $("#mini-site").dataset.theme = selectedTheme;
  const card = $("#mini-site");
  card.classList.remove("theme-celestial", "theme-garden", "theme-sunset", "theme-cinema");
  card.classList.add("theme-" + selectedTheme);
}

function selectedMoodName() {
  return ({
    dreamy: "dreamy and tender",
    joyful: "joyful and bright",
    timeless: "timeless and elegant",
    playful: "playful and sweet"
  })[$mood.value] || "dreamy and tender";
}

function defaultLetter(name, occasion, prompt) {
  const intro = occasion === "A little something for you" ? "I made this little place just for you." : "For your " + occasion.toLowerCase() + ".";
  const details = String(prompt || "").trim();
  const detailLine = details
    ? "\n\nI kept thinking about the way you " + details.replace(/[.!?]+$/, "") + ". It is one of those small things that makes the world feel warmer."
    : "\n\nThere are so many little things about you that make ordinary days feel special.";
  return "Dear " + name + ",\n\n" + intro + detailLine + "\n\nI hope this feels like a pause in the middle of everything: a reminder that you are seen, appreciated, and loved exactly as you are. I am lucky to have you in my life, and I hope we get to make many more memories together.";
}

async function writeLetterLocally(name, occasion, prompt, signature) {
  if (!localEngine) return defaultLetter(name, occasion, prompt, signature);
  const messages = [
    {
      role: "system",
      content: "You write intimate, grounded gift letters. Write only the letter, with line breaks, in a natural human voice. Use the recipient and occasion supplied by the user. Use only details present in the brief; never invent a memory, promise, relationship fact, or quote. Avoid clichés and exaggerated claims. Keep it between 110 and 170 words. Do not mention AI, prompts, websites, or technology. Write the body only; the sign-off is added separately below the letter."
    },
    {
      role: "user",
      content: "Recipient: " + name + "\nOccasion: " + occasion + "\nDesired feeling: " + selectedMoodName() + "\nSign-off: " + (signature || "With all my love") + "\nPersonal brief: " + prompt
    }
  ];
  const result = await localEngine.chat.completions.create({
    messages,
    temperature: 0.72,
    max_tokens: 270
  });
  const text = result?.choices?.[0]?.message?.content?.trim();
  return text && text.length > 20 ? text : defaultLetter(name, occasion, prompt, signature);
}

function inferTheme(prompt, occasion, mood) {
  const story = (String(prompt || "") + " " + String(occasion || "")).toLowerCase();
  const signals = [
    ["garden", /\b(flowers?|garden|plants?|grow|forest|picnic|spring|nature)\b/g],
    ["sunset", /\b(sunset|sunrise|beach|summer|road ?trip|warm|golden|vacation)\b/g],
    ["cinema", /\b(movie|film|cinema|theatre|theater|jazz|music|song|concert|album|dance|record)\b/g],
    ["celestial", /\b(stars?|moon|night|space|sky|dream|universe|midnight)\b/g]
  ];
  const ranked = signals.map(([theme, pattern]) => [theme, (story.match(pattern) || []).length]);
  ranked.sort((a, b) => b[1] - a[1]);
  if (ranked[0][1] > 0) return ranked[0][0];
  return ({ joyful: "sunset", timeless: "cinema", playful: "garden", dreamy: "celestial" })[mood] || "celestial";
}

function getFormValues() {
  const prompt = $prompt.value.trim();
  const name = $recipient.value.trim() || "someone wonderful";
  const occasion = $occasion.value;
  const signature = $signature.value.trim() || "With all my love";
  const theme = themeWasChosen ? selectedTheme : inferTheme(prompt, occasion, $mood.value);
  return { prompt, name, occasion, signature, theme, mood: $mood.value, format: selectedFormat };
}

function makePreviewDraft(values, note) {
  return {
    id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
    name: values.name,
    occasion: values.occasion,
    signature: values.signature,
    prompt: values.prompt,
    theme: values.theme,
    mood: values.mood,
    format: values.format || "letter",
    note,
    details: ["", "", ""],
    photo: "",
    voiceNote: "",
    trackTitle: "",
    trackArtist: "",
    trackUrl: "",
    surpriseQuestion: "",
    surpriseAnswer: "",
    surpriseNote: "",
    createdAt: new Date().toISOString()
  };
}

function renderExport(draft) {
  const name = safeText(draft.name);
  const occasion = safeText(draft.occasion);
  const signature = safeText(draft.signature || "With all my love");
  const note = safeText(draft.note).replace(/\r?\n/g, "<br>");
  const details = (draft.details || []).filter((item) => String(item || "").trim());
  const format = formatNames[draft.format] ? draft.format : "letter";
  const heading = formatHeadings[format];
  const cards = details.length
    ? '<div class="moment-grid">' + details.map((item, index) => format === "reasons"
      ? '<details class="moment reason"><summary><span>0' + (index + 1) + '</span><strong>Open this little reason&nbsp; ✧</strong></summary><p>' + safeText(item) + '</p></details>'
      : '<article class="moment"><span>0' + (index + 1) + '</span><p>' + safeText(item) + '</p></article>').join("") + '</div>'
    : '<p class="closing-copy">Come back to this little corner whenever you need a reminder of how loved you are.</p>';
  const photoStyle = draft.photo ? ' style="--keepsake-photo:url(&quot;' + safeText(draft.photo) + '&quot;)"' : "";
  const theme = safeText(String(draft.theme || "celestial").toLowerCase());
  const title = "A little world for " + draft.name;
  const photoBlock = draft.photo
    ? '<figure class="photo-frame"><img src="' + safeText(draft.photo) + '" alt="A favorite photo of ' + name + '"><figcaption>One of my favorite memories.</figcaption></figure>'
    : "";
  const voiceBlock = String(draft.voiceNote || "").startsWith("data:audio/")
    ? '<section class="voice-card"><p class="section-kicker">A NOTE IN MY OWN VOICE</p><h2>Listen whenever you like.</h2><audio controls preload="metadata" src="' + safeText(draft.voiceNote) + '">Your browser cannot play this voice note.</audio></section>'
    : "";
  const trackUrl = safeHttpUrl(draft.trackUrl);
  const trackBlock = format === "soundtrack" && (draft.trackTitle || trackUrl)
    ? '<section class="track-card"><span class="record-art" aria-hidden="true">♫</span><div><p class="section-kicker">PRESS PLAY ON A MEMORY</p><h2>' + safeText(draft.trackTitle || "Our song") + '</h2><p class="track-artist">' + safeText(draft.trackArtist || "") + '</p>' + (trackUrl ? '<a class="track-link" href="' + safeText(trackUrl) + '" target="_blank" rel="noopener noreferrer">Listen to our song&nbsp; ↗</a>' : '<p class="track-hint">Add a valid song link in the editor to make this playable.</p>') + '</div></section>'
    : "";
  const surpriseQuestion = safeText(draft.surpriseQuestion || "What is one little thing only we know?");
  const surpriseAnswer = safeText(draft.surpriseAnswer || "The answer is in all of our favorite memories.");
  const surpriseBlock = format === "surprise"
    ? '<section class="surprise-card"><p class="section-kicker">A SMALL QUESTION, JUST FOR US</p><h2>' + surpriseQuestion + '</h2><button class="surprise-reveal" type="button" aria-expanded="false" onclick="this.setAttribute(\'aria-expanded\',\'true\');this.nextElementSibling.hidden=false;this.hidden=true">Reveal the answer&nbsp; ✦</button><p class="surprise-answer" hidden>' + surpriseAnswer + '</p></section>'
    : "";
  const finalNote = safeText(draft.surpriseNote || "I hope you never forget: you make the world softer just by being in it.").replace(/\r?\n/g, "<br>");
  const exportCss = String.raw`
    .page.experience-museum .moment-grid{display:flex;flex-direction:column;gap:0;max-width:720px;margin:0 auto;text-align:left;border-left:1px solid color-mix(in srgb,var(--a) 50%,transparent);padding-left:24px}.page.experience-museum .moment{min-height:0;border:0;border-bottom:1px solid rgba(255,255,255,.11);background:transparent;padding:20px 22px}.page.experience-museum .moment:before{content:"";position:absolute;left:-30px;top:25px;width:10px;height:10px;border:1px solid var(--a);border-radius:50%;background:#161725;box-shadow:0 0 12px var(--glow)}.page.experience-reasons .moment-grid{max-width:850px;margin:0 auto}.moment.reason{padding:0;min-height:110px}.moment.reason summary{min-height:110px;display:flex;align-items:center;gap:17px;padding:20px;cursor:pointer;list-style:none}.moment.reason summary::-webkit-details-marker{display:none}.moment.reason summary strong{font:italic 17px Georgia,serif;color:#eadde2}.moment.reason[open] summary{min-height:50px;border-bottom:1px solid rgba(255,255,255,.1)}.moment.reason[open] p{padding:0 20px 19px;margin:12px 0 0}.voice-card,.track-card,.surprise-card{margin:18px auto 74px;padding:clamp(23px,5vw,52px);max-width:780px;border:1px solid rgba(255,255,255,.14);background:radial-gradient(ellipse at 15% 0%,color-mix(in srgb,var(--glow) 23%,transparent),transparent 55%),rgba(255,255,255,.025);text-align:center}.voice-card h2,.track-card h2,.surprise-card h2{font-size:clamp(25px,4vw,40px)}.voice-card audio{width:min(420px,100%);margin-top:16px;accent-color:var(--a)}.track-card{display:flex;align-items:center;justify-content:center;gap:27px;text-align:left}.record-art{flex:0 0 112px;width:112px;height:112px;display:grid;place-items:center;border-radius:50%;background:repeating-radial-gradient(circle,#171722 0 5px,#282434 6px 7px);color:var(--a);font-size:37px;box-shadow:0 0 35px color-mix(in srgb,var(--glow) 32%,transparent);animation:float 9s ease-in-out infinite}.track-card .section-kicker{margin:0}.track-artist,.track-hint{font:11px/1.6 Arial,sans-serif;color:#aba2af}.track-link,.surprise-reveal{display:inline-block;margin-top:10px;border:1px solid color-mix(in srgb,var(--a) 65%,transparent);padding:11px 15px;color:#f4e1df;background:rgba(255,255,255,.035);font:9px Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;cursor:pointer}.track-link:hover,.surprise-reveal:hover{background:var(--a);color:#201822}.surprise-answer{margin:18px auto 0;max-width:560px;color:#ead8dd;font:italic 19px/1.7 Georgia,serif}.surprise-answer[hidden]{display:none}.reveal-note{pointer-events:auto}.page.reduce-motion .art,.page.reduce-motion .record-art{animation:none}.page.reduce-motion .reveal-note{transition:none}.end{flex-wrap:wrap;gap:10px}.end .made-by{width:100%;text-align:center;opacity:.65}@media(max-width:650px){.track-card{flex-direction:column;text-align:center;gap:17px}.record-art{flex-basis:82px;width:82px;height:82px}.voice-card,.track-card,.surprise-card{margin-bottom:54px}.page.experience-museum .moment-grid{margin-left:8px}.moment.reason summary{min-height:90px}}
    @media print{body{background:#fff;color:#211b20}.backdrop{opacity:.2}.page{background:#fff;color:#211b20}.nav,.sound,.scroll-mark,.open-note{display:none}.hero{min-height:420px}.art{animation:none;opacity:.55}.section,.voice-card,.track-card,.surprise-card,.moment{break-inside:avoid;border-color:#d9ccd2;color:#211b20}.letter,.moment p,.closing-copy,.track-artist,.surprise-answer{color:#332b31}.moments{padding-bottom:25px}.reveal-wrap{display:none}a{color:#533847}}
  `;
  const formatTagline = formatTaglines[format];
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="theme-color" content="#11111b">\n<title>' + safeText(title) + '</title>\n<style>\n' +
    '*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#10111a;color:#f6efe8;font-family:Georgia,"Times New Roman",serif;overflow-x:hidden}.page{min-height:100vh;position:relative;isolation:isolate;--a:#eeb8c1;--b:#b6a6dc;--glow:#9d779f}.page.theme-garden{--a:#e0c9a7;--b:#9db6a0;--glow:#527d71}.page.theme-sunset{--a:#ffd1ad;--b:#e68f91;--glow:#d27771}.page.theme-cinema{--a:#e3b6ac;--b:#9884ad;--glow:#936178}.backdrop{position:absolute;inset:0;z-index:-2;background:radial-gradient(ellipse at 50% 22%,color-mix(in srgb,var(--glow) 38%,transparent),transparent 50%),radial-gradient(ellipse at 82% 73%,rgba(91,80,122,.2),transparent 40%),linear-gradient(155deg,#161725,#0e1019 62%,#17121b)}.backdrop:after{content:"";position:absolute;inset:0;opacity:.12;background-image:radial-gradient(#fff 0.6px,transparent .8px);background-size:37px 37px;mask-image:linear-gradient(transparent,#000 20%,#000 75%,transparent)}.wrap{width:min(1050px,calc(100% - 40px));margin:auto}.nav{height:76px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,.11);font:10px Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#c2b8c0}.brand{font:italic 18px Georgia,serif;letter-spacing:-.03em;text-transform:none;color:#fff}.brand b{color:var(--a);font-weight:400}.nav-tag{font-size:8px;opacity:.75}.hero{min-height:610px;display:grid;place-items:center;text-align:center;position:relative;padding:78px 0 72px;overflow:hidden}.art{position:absolute;width:min(70vw,520px);aspect-ratio:1;border-radius:50%;top:55px;left:50%;transform:translateX(-50%);background:radial-gradient(circle at 33% 27%,rgba(255,231,224,.85),rgba(228,164,188,.44) 10%,rgba(113,91,137,.42) 33%,rgba(41,47,75,.12) 58%,transparent 69%);filter:saturate(.82);box-shadow:inset -26px -19px 56px rgba(8,10,24,.38),0 0 100px color-mix(in srgb,var(--glow) 25%,transparent);animation:float 9s ease-in-out infinite}.art:before,.art:after{content:"";position:absolute;left:50%;top:50%;width:122%;height:37%;border:1px solid color-mix(in srgb,var(--a) 58%,transparent);border-radius:50%;transform:translate(-50%,-50%) rotate(-24deg) rotateX(58deg);box-shadow:0 0 24px color-mix(in srgb,var(--glow) 22%,transparent)}.art:after{width:136%;height:46%;transform:translate(-50%,-50%) rotate(31deg) rotateX(62deg);border-color:color-mix(in srgb,var(--b) 45%,transparent)}.photo-glow{position:absolute;inset:12%;background-image:var(--keepsake-photo);background-size:cover;background-position:center;border-radius:50%;opacity:.56;mix-blend-mode:screen;mask-image:radial-gradient(circle,#000 28%,transparent 67%)}.hero-content{position:relative;z-index:1;margin-top:76px}.eyebrow{font:9px Arial,sans-serif;text-transform:uppercase;letter-spacing:.22em;color:var(--a)}h1{font-size:clamp(54px,10vw,102px);font-weight:400;letter-spacing:-.075em;line-height:.92;margin:22px 0 16px;text-shadow:0 12px 34px rgba(0,0,0,.24)}h1 em{font-weight:400;color:var(--a)}.subline{font:12px/1.8 Arial,sans-serif;letter-spacing:.06em;color:#c4bac7;max-width:420px;margin:0 auto}.open-note{margin-top:35px;border:1px solid color-mix(in srgb,var(--a) 67%,transparent);background:rgba(20,17,28,.32);padding:12px 17px;color:#f3e5e0;text-transform:uppercase;font:9px Arial,sans-serif;letter-spacing:.14em;cursor:pointer;transition:all .2s}.open-note:hover{background:var(--a);color:#201822;transform:translateY(-2px)}.scroll-mark{position:absolute;bottom:20px;left:50%;transform:translateX(-50%);font:7px Arial,sans-serif;letter-spacing:.16em;color:#918998}.section{padding:83px 0;border-top:1px solid rgba(255,255,255,.1)}.letter-layout{display:grid;grid-template-columns:.68fr 1fr;gap:10%;align-items:start}.section-kicker{font:9px Arial,sans-serif;letter-spacing:.19em;text-transform:uppercase;color:var(--a)}h2{font-weight:400;font-size:clamp(37px,5vw,58px);letter-spacing:-.055em;line-height:1.02;margin:13px 0}.section-lede{font:11px/1.8 Arial,sans-serif;color:#aaa3b0;max-width:280px}.letter{font-size:clamp(16px,1.8vw,20px);line-height:1.85;color:#e5dadb;white-space:normal}.letter::first-letter{font-size:1.55em;color:var(--a)}.sign{font-style:italic;color:var(--a);margin-top:23px}.photo-frame{margin:40px auto 0;width:min(600px,100%);padding:11px 11px 8px;background:#e9dcd3;transform:rotate(-1deg);box-shadow:0 18px 44px rgba(0,0,0,.28)}.photo-frame img{display:block;width:100%;max-height:420px;object-fit:cover}.photo-frame figcaption{text-align:center;color:#65525b;padding:9px 0 3px;font:italic 12px Georgia,serif}.moments{text-align:center;padding-bottom:85px}.moments h2{margin:16px auto 28px}.moment-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;text-align:left}.moment{min-height:148px;border:1px solid rgba(255,255,255,.13);background:rgba(255,255,255,.025);padding:17px;position:relative;overflow:hidden}.moment:after{content:"";position:absolute;width:110px;height:110px;right:-52px;bottom:-56px;border-radius:50%;background:var(--glow);opacity:.15;filter:blur(15px)}.moment span{font:8px Arial,sans-serif;letter-spacing:.14em;color:var(--a)}.moment p{font-size:18px;line-height:1.4;margin:17px 0 0}.closing-copy{max-width:430px;margin:0 auto;color:#b7afba;font:12px/1.8 Arial,sans-serif}.reveal-wrap{text-align:center;padding:15px 0 90px}.reveal{background:none;border:0;color:#cdb9cb;font:italic 14px Georgia,serif;cursor:pointer;padding:8px 15px}.reveal:hover{color:#fff}.reveal-note{max-width:490px;margin:10px auto 0;padding:25px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);font-size:18px;line-height:1.6;opacity:0;transform:translateY(8px);transition:.45s;pointer-events:none}.reveal-note.open{opacity:1;transform:none}.end{border-top:1px solid rgba(255,255,255,.1);padding:24px 0 31px;display:flex;justify-content:space-between;color:#928c98;font:8px Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase}.sound{position:fixed;right:15px;bottom:15px;border:1px solid rgba(255,255,255,.16);background:rgba(11,11,19,.56);backdrop-filter:blur(8px);border-radius:30px;padding:10px 12px;color:#ded1d7;font:9px Arial,sans-serif;cursor:pointer}.sound:hover{border-color:var(--a)}@keyframes float{0%,100%{transform:translateX(-50%) translateY(0)}50%{transform:translateX(-50%) translateY(-11px)}}@media(max-width:650px){.wrap{width:calc(100% - 30px)}.nav{height:62px}.hero{min-height:560px;padding-top:50px}.art{width:95vw;top:65px}.hero-content{margin-top:82px}h1{font-size:clamp(53px,15vw,80px)}.section{padding:59px 0}.letter-layout{grid-template-columns:1fr;gap:25px}.moment-grid{grid-template-columns:1fr}.moment{min-height:95px}.moment p{margin-top:11px}.end{font-size:7px;gap:8px}.sound{right:9px;bottom:9px}}\n' +
    exportCss + '</style>\n</head>\n<body>\n<div class="page theme-' + theme + ' experience-' + format + (draft.reduceMotion ? ' reduce-motion' : '') + '"' + photoStyle + '><div class="backdrop"></div><div class="wrap"><header class="nav"><span class="brand">a little world<b>.</b></span><span class="nav-tag">MADE FOR ONE</span></header><main><section class="hero"><div class="art"><div class="photo-glow"></div></div><div class="hero-content"><p class="eyebrow">' + occasion + '</p><h1>For <em>' + name + '</em></h1><p class="subline">' + safeText(formatTagline) + '</p><button class="open-note" onclick="document.getElementById(\'letter\').scrollIntoView({behavior:\'smooth\'})">Open your note&nbsp; ↗</button></div><span class="scroll-mark">A LITTLE WORLD TO EXPLORE &nbsp; ↓</span></section><section class="section letter-layout" id="letter"><div><p class="section-kicker">A NOTE, JUST FOR YOU</p><h2>Some things<br>deserve a place<br>to stay.</h2><p class="section-lede">Read this slowly. It was made with you in mind.</p></div><div class="letter">' + note + '<p class="sign">' + signature + '</p></div></section>' + photoBlock + voiceBlock + '<section class="section moments"><p class="section-kicker">' + heading.eyebrow + '</p><h2>' + heading.title + '</h2>' + cards + '</section>' + trackBlock + surpriseBlock + '<section class="reveal-wrap"><button class="reveal" aria-expanded="false" onclick="this.setAttribute(\'aria-expanded\',this.nextElementSibling.classList.toggle(\'open\'))">One more little thing&nbsp; ✦</button><div class="reveal-note">' + finalNote + '</div></section></main><footer class="end"><span>Made with all my heart</span><span>Keep this little world close</span></footer></div><button class="sound" id="sound" onclick="toggleSound()">♫ &nbsp; Ambient sound</button></div>\n<script>\nlet audioContext=null;let tones=[];let soundOn=false;function toggleSound(){if(soundOn){tones.forEach(function(t){try{t.stop()}catch(e){}});tones=[];soundOn=false;document.getElementById("sound").textContent="♫  Ambient sound";window.parent.postMessage({type:"dearly-sound-state",on:false},"*");return}try{audioContext=audioContext||new(window.AudioContext||window.webkitAudioContext)();var master=audioContext.createGain();master.gain.value=.018;master.connect(audioContext.destination);[174.61,261.63,349.23].forEach(function(f,i){var o=audioContext.createOscillator();var g=audioContext.createGain();o.type=i===1?"sine":"triangle";o.frequency.value=f;o.detune.value=(i-1)*7;g.gain.value=i===2?.22:.36;o.connect(g);g.connect(master);o.start();tones.push(o)});soundOn=true;document.getElementById("sound").textContent="♫  Sound on"}catch(e){document.getElementById("sound").textContent="Sound unavailable"}window.parent.postMessage({type:"dearly-sound-state",on:soundOn},"*")}window.toggleSound=toggleSound;window.addEventListener("message",function(event){if(event.source===window.parent&&event.data&&event.data.type==="dearly-toggle-sound")toggleSound()});\n</script>\n</body>\n</html>';
}

function readEditorIntoDraft() {
  if (!currentDraft) return;
  currentDraft.note = $letterEdit.value;
  currentDraft.signature = $("#signature-edit").value.trim() || currentDraft.signature;
  currentDraft.details = [$("#detail-one").value, $("#detail-two").value, $("#detail-three").value];
  currentDraft.format = $("#editor-format").value;
  currentDraft.trackTitle = $("#track-title").value.trim();
  currentDraft.trackArtist = $("#track-artist").value.trim();
  currentDraft.trackUrl = $("#track-url").value.trim();
  currentDraft.surpriseQuestion = $("#surprise-question").value.trim();
  currentDraft.surpriseAnswer = $("#surprise-answer").value.trim();
  currentDraft.surpriseNote = $("#reveal-note-edit").value.trim();
  currentDraft.reduceMotion = $("#reduce-motion").checked;
}

function updateLetterCount() {
  const text = $letterEdit.value.trim();
  const words = text ? text.split(/\s+/).length : 0;
  const characters = $letterEdit.value.length;
  $("#letter-count").textContent = words + (words === 1 ? " word" : " words") + " · " + characters.toLocaleString() + " characters";
}

function setWritingMode(expanded, moveFocus = true) {
  const button = $("#writing-maximize");
  $editorModal.classList.toggle("writing-maximized", expanded);
  button.setAttribute("aria-expanded", String(expanded));
  $("#writing-maximize-label").textContent = expanded ? "Close writing mode" : "Expand writing space";
  if (moveFocus) (expanded ? $letterEdit : button).focus();
}

function refreshPreview() {
  if (!currentDraft) return;
  readEditorIntoDraft();
  syncFormatFields(currentDraft.format);
  setFormat(currentDraft.format);
  $preview.srcdoc = renderExport(currentDraft);
  $("#sound-toggle").innerHTML = "♫ <span>Sound off</span>";
}

async function createKeepsake() {
  if (activeDictation?.target === $prompt) {
    stopActiveDictation();
    showToast("Voice typing is finishing. Try again after the last words appear.");
    return;
  }
  const values = getFormValues();
  if (!themeWasChosen) setTheme(values.theme);
  if (!values.prompt) {
    $error.hidden = false;
    $error.textContent = "Add a few words about them first. The little details are the heart of it.";
    $prompt.focus();
    return;
  }
  $error.hidden = true;
  $create.disabled = true;
  const createLabel = $create.querySelector("span:nth-child(2)");
  const oldLabel = createLabel.textContent;
  createLabel.textContent = localEngine ? "Writing the note on this device…" : "Making a little world…";
  try {
    let note = defaultLetter(values.name, values.occasion, values.prompt, values.signature);
    if (localEngine) {
      try {
        note = await writeLetterLocally(values.name, values.occasion, values.prompt, values.signature);
      } catch {
        showToast("Local writer was interrupted. Your keepsake is ready in instant mode.");
      }
    }
    currentDraft = makePreviewDraft(values, note);
    openEditor(currentDraft);
  } finally {
    createLabel.textContent = oldLabel;
    $create.disabled = false;
  }
}

function openEditor(draft, returnFocus = document.activeElement) {
  editorReturnFocus = returnFocus;
  currentDraft = { ...draft, details: [...(draft.details || ["", "", ""])], photo: draft.photo || "", voiceNote: draft.voiceNote || "", format: formatNames[draft.format] ? draft.format : "letter" };
  $("#editor-recipient").textContent = currentDraft.name;
  $("#letter-edit").value = currentDraft.note;
  $("#letter-edit").setSelectionRange($letterEdit.value.length, $letterEdit.value.length);
  setWritingMode(false, false);
  updateLetterCount();
  $("#detail-one").value = currentDraft.details[0] || "";
  $("#detail-two").value = currentDraft.details[1] || "";
  $("#detail-three").value = currentDraft.details[2] || "";
  $("#signature-edit").value = currentDraft.signature || "";
  $("#reveal-note-edit").value = currentDraft.surpriseNote || "";
  $("#track-title").value = currentDraft.trackTitle || "";
  $("#track-artist").value = currentDraft.trackArtist || "";
  $("#track-url").value = currentDraft.trackUrl || "";
  $("#surprise-question").value = currentDraft.surpriseQuestion || "";
  $("#surprise-answer").value = currentDraft.surpriseAnswer || "";
  $("#reduce-motion").checked = Boolean(currentDraft.reduceMotion);
  $("#editor-format").value = currentDraft.format;
  setFormat(currentDraft.format);
  syncFormatFields(currentDraft.format);
  $("#photo-state").textContent = currentDraft.photo ? "Photo included · kept on this device" : "No photo added";
  $("#photo-clear").hidden = !currentDraft.photo;
  const voicePreview = $("#voice-preview");
  voicePreview.hidden = !currentDraft.voiceNote;
  if (currentDraft.voiceNote) voicePreview.src = currentDraft.voiceNote;
  else voicePreview.removeAttribute("src");
  $("#voice-status").textContent = currentDraft.voiceNote ? "Voice note ready · kept on this device" : "Recorded on this device · never uploaded";
  $("#voice-clear").hidden = !currentDraft.voiceNote;
  $("#preview-url").textContent = shortSlug(currentDraft.name) + "-keepsake.html";
  $preview.srcdoc = renderExport(currentDraft);
  $("#sound-toggle").innerHTML = "♫ <span>Sound off</span>";
  $editorModal.hidden = false;
  document.body.style.overflow = "hidden";
  $("#close-editor").focus();
}

function closeEditor() {
  stopActiveDictation();
  if (voiceRecorder?.state === "recording") voiceRecorder.stop();
  setWritingMode(false, false);
  $editorModal.hidden = true;
  document.body.style.overflow = "";
  const target = editorReturnFocus;
  editorReturnFocus = null;
  if (target?.isConnected && !target.closest("[hidden]")) target.focus();
  else $("#create-button").focus();
}

function setDictationButton(session, listening) {
  session.button.setAttribute("aria-pressed", String(listening));
  session.button.classList.toggle("is-listening", listening);
  session.button.querySelector(".dictation-label").textContent = listening ? "Stop voice typing" : "Voice type";
}

function finishDictation(session, message) {
  if (activeDictation !== session) return;
  activeDictation = null;
  setDictationButton(session, false);
  if (message) session.status.textContent = message;
}

function stopActiveDictation() {
  const session = activeDictation;
  if (!session) return;
  session.status.textContent = "Finishing voice typing…";
  try {
    session.recognition.stop();
  } catch {
    finishDictation(session, "Voice typing stopped.");
  }
}

function recognitionText(results) {
  let transcript = "";
  Array.from(results || []).forEach((result) => {
    const segment = String(result?.[0]?.transcript || "").trim();
    if (!segment) return;
    if (!transcript) transcript = segment;
    else if (/^[,.;:!?%)\]}]/.test(segment)) transcript = transcript.replace(/\s+$/, "") + segment;
    else transcript = transcript.replace(/\s+$/, "") + " " + segment;
  });
  return transcript;
}

function updateDictatedText(session, transcript) {
  let insertion = String(transcript || "").trim();
  if (!insertion) return;
  const prefix = session.prefix;
  const suffix = session.suffix;
  if (prefix && !/\s$/.test(prefix) && !/^[,.;:!?%)\]}]/.test(insertion)) insertion = " " + insertion;
  if (suffix && !/^\s/.test(suffix) && !/^[,.;:!?%)\]}]/.test(suffix)) insertion += " ";
  const limit = session.target.maxLength;
  if (limit > 0) {
    const available = Math.max(0, limit - prefix.length - suffix.length);
    if (!available) {
      session.status.textContent = "The text limit is full. Delete a few characters to keep dictating.";
      stopActiveDictation();
      return;
    }
    if (insertion.length > available) {
      insertion = insertion.slice(0, available);
      session.status.textContent = "The text limit was reached.";
      session.recognition.stop();
    }
  }
  session.target.value = prefix + insertion + suffix;
  const cursor = prefix.length + insertion.length;
  session.target.setSelectionRange(cursor, cursor);
  session.target.dispatchEvent(new Event("input", { bubbles: true }));
}

function toggleDictation(buttonId, statusId, target) {
  if (activeDictation?.button.id === buttonId) {
    stopActiveDictation();
    return;
  }
  if (activeDictation) {
    const previous = activeDictation;
    activeDictation = null;
    try { previous.recognition.abort(); } catch {}
    setDictationButton(previous, false);
    previous.status.textContent = "Voice typing stopped.";
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const button = $("#" + buttonId);
  const status = $("#" + statusId);
  if (!Recognition) {
    status.textContent = "Voice typing is not available in this browser. Try your keyboard’s microphone dictation.";
    showToast("This browser does not support built-in voice typing.");
    return;
  }
  const recognition = new Recognition();
  const selectionStart = target.selectionStart ?? target.value.length;
  const selectionEnd = target.selectionEnd ?? selectionStart;
  const session = {
    button,
    status,
    target,
    recognition,
    prefix: target.value.slice(0, selectionStart),
    suffix: target.value.slice(selectionEnd),
    heardSpeech: false,
    errorMessage: ""
  };
  activeDictation = session;
  recognition.lang = navigator.language || document.documentElement.lang || "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onstart = () => {
    if (activeDictation !== session) return;
    setDictationButton(session, true);
    status.textContent = "Listening now. Speak naturally.";
  };
  recognition.onresult = (event) => {
    if (activeDictation !== session) return;
    const transcript = recognitionText(event.results);
    if (!transcript) return;
    session.heardSpeech = true;
    updateDictatedText(session, transcript);
    if (activeDictation === session) status.textContent = "Listening… your words appear as you speak.";
  };
  recognition.onerror = (event) => {
    if (activeDictation !== session) return;
    const messages = {
      "not-allowed": "Microphone access was denied. Allow it in your browser settings.",
      "service-not-allowed": "This browser blocked its speech service.",
      "audio-capture": "No microphone was found. Check your microphone and try again.",
      network: "The speech service needs a connection. Check your internet and try again.",
      "no-speech": "No speech was detected. Tap to try again.",
      "language-not-supported": "This browser does not support speech recognition for your device language.",
      aborted: "Voice typing stopped."
    };
    session.errorMessage = messages[event.error] || "Voice typing could not start. Check microphone access and try again.";
  };
  recognition.onend = () => {
    if (activeDictation !== session) return;
    const message = session.errorMessage || (session.heardSpeech ? "Voice typing stopped." : "No speech was detected. Tap to try again.");
    finishDictation(session, message);
  };
  setDictationButton(session, true);
  status.textContent = "Starting microphone…";
  try {
    recognition.start();
  } catch {
    finishDictation(session, "Could not start voice typing. Check microphone access and try again.");
    showToast("Allow microphone access to use voice typing.");
  }
}

async function toggleVoiceRecording() {
  const button = $("#voice-record");
  const status = $("#voice-status");
  if (voiceRecorder?.state === "recording") {
    window.clearTimeout(voiceTimeout);
    status.textContent = "Finishing your voice note…";
    voiceRecorder.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    showToast("Voice recording is not supported by this browser.");
    status.textContent = "Try the current version of Chrome, Edge, Safari, or Firefox.";
    return;
  }
  try {
    voiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported?.(type));
    voiceRecorder = new MediaRecorder(voiceStream, mimeType ? { mimeType, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 });
    const chunks = [];
    voiceRecorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
    voiceRecorder.onstop = () => {
      voiceStream?.getTracks().forEach((track) => track.stop());
      voiceStream = null;
      button.textContent = "● Record a voice note";
      button.classList.remove("recording");
      if (!chunks.length) {
        status.textContent = "No audio was recorded.";
        return;
      }
      const blob = new Blob(chunks, { type: voiceRecorder.mimeType || chunks[0].type || "audio/webm" });
      if (blob.size > 1500000) {
        status.textContent = "That recording was too large to save privately in this browser.";
        showToast("Try a shorter voice note.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        currentDraft.voiceNote = String(reader.result || "");
        $("#voice-preview").src = currentDraft.voiceNote;
        $("#voice-preview").hidden = false;
        $("#voice-clear").hidden = false;
        status.textContent = "Voice note ready · kept on this device";
        refreshPreview();
      };
      reader.readAsDataURL(blob);
    };
    voiceRecorder.start();
    button.textContent = "■ Stop recording";
    button.classList.add("recording");
    status.textContent = "Recording now · up to 30 seconds";
    voiceTimeout = window.setTimeout(() => {
      if (voiceRecorder?.state === "recording") voiceRecorder.stop();
    }, 30000);
  } catch (error) {
    console.warn("Voice recording could not start", error);
    status.textContent = "Microphone access was not available.";
    showToast("Allow microphone access to record a private note.");
  }
}

function clearPhoto() {
  if (!currentDraft) return;
  currentDraft.photo = "";
  $("#photo-upload").value = "";
  $("#photo-state").textContent = "No photo added";
  $("#photo-clear").hidden = true;
  refreshPreview();
}

function clearVoiceNote() {
  if (!currentDraft) return;
  currentDraft.voiceNote = "";
  $("#voice-preview").pause();
  $("#voice-preview").removeAttribute("src");
  $("#voice-preview").hidden = true;
  $("#voice-clear").hidden = true;
  $("#voice-status").textContent = "Recorded on this device · never uploaded";
  refreshPreview();
}

async function loadLocalWriter() {
  const button = $("#local-ai-button");
  const status = $("#ai-status");
  if (localEngine) {
    showToast("Your local writer is ready. Try creating the note again.");
    return;
  }
  if (localEngineLoading) return;
  if (!navigator.gpu) {
    status.textContent = "This browser does not offer WebGPU. Instant mode still works.";
    showToast("This device can use instant mode; local AI needs WebGPU.");
    return;
  }
  localEngineLoading = true;
  button.disabled = true;
  button.textContent = "Loading…";
  $("#ai-progress-wrap").hidden = false;
  status.textContent = "The first download is about 900 MB. It stays in your browser cache.";
  try {
    const module = await import("https://esm.sh/@mlc-ai/web-llm@0.2.89");
    localEngine = await module.CreateMLCEngine(MODEL_ID, {
      initProgressCallback: (progress) => {
        const ratio = Number(progress?.progress || 0);
        $("#ai-progress-fill").style.width = Math.max(0, Math.min(100, ratio * 100)) + "%";
        $("#ai-progress-label").textContent = progress?.text || "Preparing your local writer…";
      }
    });
    status.textContent = "Ready · your writing stays on this device";
    $("#ai-progress-fill").style.width = "100%";
    $("#ai-progress-label").textContent = "Ready to write locally";
    button.textContent = "Ready ✦";
    button.disabled = false;
    button.classList.add("ready");
    showToast("Your private local writer is ready.");
  } catch (error) {
    console.warn("On-device writer could not start", error);
    status.textContent = "Could not load local AI. Instant mode is still ready.";
    $("#ai-progress-label").textContent = "Load failed · you can try again";
    button.textContent = "Try again ↗";
    button.disabled = false;
    showToast("Local AI could not start on this device.");
  } finally {
    localEngineLoading = false;
  }
}

function saveCurrentDraft() {
  if (!currentDraft) return;
  refreshDraftFromEditor();
  const drafts = readDrafts();
  const existingIndex = drafts.findIndex((draft) => draft.id === currentDraft.id);
  const saved = { ...currentDraft, updatedAt: new Date().toISOString() };
  if (existingIndex >= 0) drafts.splice(existingIndex, 1);
  drafts.unshift(saved);
  if (writeDrafts(drafts)) showToast("Draft saved on this device.");
}

function refreshDraftFromEditor() {
  readEditorIntoDraft();
}

function makeKeepsakeFile() {
  refreshDraftFromEditor();
  const html = renderExport(currentDraft);
  return new File([html], shortSlug(currentDraft.name) + "-little-world.html", { type: "text/html;charset=utf-8" });
}

function downloadFile(file, name) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = shortSlug(name) + "-little-world.html";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  showToast("Their little world is ready to share.");
}

function downloadSavedDraft(draft) {
  const file = new File([renderExport(draft)], shortSlug(draft.name) + "-little-world.html", { type: "text/html;charset=utf-8" });
  downloadFile(file, draft.name);
}

function downloadCurrentDraft() {
  if (!currentDraft) return;
  downloadFile(makeKeepsakeFile(), currentDraft.name);
}

function renderSavedList() {
  const drafts = readDrafts();
  const query = $("#saved-search").value.trim().toLowerCase();
  const filtered = drafts.filter((draft) => !query || [draft.name, draft.occasion, draft.prompt, formatNames[draft.format]].join(" ").toLowerCase().includes(query));
  const list = $("#saved-list");
  list.replaceChildren();
  if (!drafts.length) {
    const empty = document.createElement("div");
    empty.className = "saved-empty";
    empty.textContent = "Your saved keepsakes will be here. Create one to begin.";
    list.append(empty);
  } else if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "saved-empty";
    empty.textContent = "No keepsakes match that search.";
    list.append(empty);
  } else {
    filtered.forEach((draft) => {
      const row = document.createElement("article");
      row.className = "saved-item";
      const thumb = document.createElement("span");
      thumb.className = "saved-thumb saved-thumb-" + (draft.theme || "celestial");
      const info = document.createElement("div");
      info.className = "saved-item-info";
      const name = document.createElement("strong");
      name.textContent = "A little world for " + draft.name;
      const meta = document.createElement("span");
      const format = formatNames[draft.format] || formatNames.letter;
      meta.textContent = format + " · " + (draft.updatedAt ? new Date(draft.updatedAt).toLocaleDateString() : "Saved locally");
      const actions = document.createElement("div");
      actions.className = "saved-actions";
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = "Open";
      open.addEventListener("click", () => {
        $savedModal.hidden = true;
        savedReturnFocus = null;
        openEditor(draft, $("#saved-open"));
      });
      const download = document.createElement("button");
      download.type = "button";
      download.textContent = "Download";
      download.addEventListener("click", () => downloadSavedDraft(draft));
      const duplicate = document.createElement("button");
      duplicate.type = "button";
      duplicate.textContent = "Duplicate";
      duplicate.addEventListener("click", () => {
        const copy = { ...draft, id: crypto.randomUUID?.() || String(Date.now()), name: draft.name + " · copy", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        writeDrafts([copy, ...readDrafts()].slice(0, 12));
        renderSavedList();
        showToast("A copy is ready to personalize.");
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Delete";
      remove.addEventListener("click", () => {
        writeDrafts(readDrafts().filter((item) => item.id !== draft.id));
        renderSavedList();
      });
      actions.append(open, download, duplicate, remove);
      info.append(name, meta);
      row.append(thumb, info, actions);
      list.append(row);
    });
  }
}

function openSaved() {
  savedReturnFocus = document.activeElement;
  renderSavedList();
  $savedModal.hidden = false;
  document.body.style.overflow = "hidden";
  $("#close-saved").focus();
}

function closeSaved() {
  $savedModal.hidden = true;
  document.body.style.overflow = "";
  const target = savedReturnFocus;
  savedReturnFocus = null;
  if (target?.isConnected && !target.closest("[hidden]")) target.focus();
  else $("#saved-open").focus();
}

function exportDraftBackup() {
  const backup = { app: "Dearly", version: 2, exportedAt: new Date().toISOString(), drafts: readDrafts() };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "dearly-keepsakes-backup.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  showToast("Your private backup was downloaded.");
}

function importDraftBackup(file) {
  if (!file) return;
  if (file.size > 15 * 1024 * 1024) {
    showToast("That backup is larger than Dearly can import here.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      const incoming = Array.isArray(parsed) ? parsed : parsed.drafts;
      if (!Array.isArray(incoming) || incoming.length > 100) throw new Error("Invalid backup");
      const normalized = incoming.filter((item) => item && typeof item.name === "string" && typeof item.note === "string").slice(0, 12).map((item) => ({
        id: String(item.id || crypto.randomUUID?.() || Date.now()),
        name: item.name.slice(0, 48),
        occasion: String(item.occasion || "A little something for you").slice(0, 100),
        signature: String(item.signature || "With all my love").slice(0, 48),
        prompt: String(item.prompt || "").slice(0, 1200),
        theme: themeNames[item.theme] ? item.theme : "celestial",
        mood: String(item.mood || "dreamy").slice(0, 24),
        format: formatNames[item.format] ? item.format : "letter",
        note: item.note.slice(0, 8000),
        details: Array.isArray(item.details) ? item.details.slice(0, 3).map((detail) => String(detail || "").slice(0, 100)) : ["", "", ""],
        photo: typeof item.photo === "string" && item.photo.startsWith("data:image/") && item.photo.length < 9000000 ? item.photo : "",
        voiceNote: typeof item.voiceNote === "string" && item.voiceNote.startsWith("data:audio/") && item.voiceNote.length < 2100000 ? item.voiceNote : "",
        trackTitle: String(item.trackTitle || "").slice(0, 80),
        trackArtist: String(item.trackArtist || "").slice(0, 80),
        trackUrl: safeHttpUrl(item.trackUrl),
        surpriseQuestion: String(item.surpriseQuestion || "").slice(0, 140),
        surpriseAnswer: String(item.surpriseAnswer || "").slice(0, 180),
        surpriseNote: String(item.surpriseNote || "").slice(0, 500),
        reduceMotion: Boolean(item.reduceMotion),
        createdAt: String(item.createdAt || new Date().toISOString()),
        updatedAt: new Date().toISOString()
      }));
      const merged = new Map(readDrafts().map((draft) => [draft.id, draft]));
      normalized.forEach((draft) => merged.set(draft.id, draft));
      writeDrafts(Array.from(merged.values()).slice(0, 12));
      renderSavedList();
      showToast("Backup imported into this browser.");
    } catch {
      showToast("That file is not a Dearly keepsakes backup.");
    }
  };
  reader.readAsText(file);
}

function setSoundState() {
  const child = $preview.contentWindow;
  if (child) child.postMessage({ type: "dearly-toggle-sound" }, "*");
}
window.addEventListener("message", (event) => {
  if (event.source !== $preview.contentWindow || event.data?.type !== "dearly-sound-state") return;
  $("#sound-toggle").innerHTML = "♫ <span>" + (event.data.on ? "Sound on" : "Sound off") + "</span>";
});

$install.addEventListener("click", async () => {
  if (!deferredInstallPrompt) {
    showToast("Open your browser menu and choose Install app or Add to Home Screen.");
    return;
  }
  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  if (choice?.outcome === "accepted") showToast("Dearly is installing on your device.");
});
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
});
window.addEventListener("appinstalled", () => {
  $install.hidden = true;
  showToast("Dearly is ready on your home screen.");
});
if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) $install.hidden = true;

$("#create-button").addEventListener("click", createKeepsake);
$("#prompt-dictation").addEventListener("click", () => toggleDictation("prompt-dictation", "prompt-dictation-status", $prompt));
$("#letter-dictation").addEventListener("click", () => toggleDictation("letter-dictation", "letter-dictation-status", $letterEdit));
$("#voice-record").addEventListener("click", toggleVoiceRecording);
$("#voice-clear").addEventListener("click", clearVoiceNote);
$("#photo-clear").addEventListener("click", clearPhoto);
$("#editor-format").addEventListener("change", () => {
  if (!currentDraft) return;
  currentDraft.format = $("#editor-format").value;
  syncFormatFields(currentDraft.format);
  setFormat(currentDraft.format);
  refreshPreview();
});
$("#reduce-motion").addEventListener("change", refreshPreview);
$("#print-site").addEventListener("click", () => {
  try { $preview.contentWindow.print(); } catch { showToast("Use your browser's Print menu to save as PDF."); }
});
$("#share-site").addEventListener("click", async () => {
  if (!currentDraft) return;
  const file = makeKeepsakeFile();
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    try { await navigator.share({ title: "A little world for " + currentDraft.name, files: [file] }); }
    catch (error) { if (error.name !== "AbortError") showToast("Sharing was unavailable. Download the keepsake instead."); }
  } else {
    downloadCurrentDraft();
    showToast("File sharing is unavailable here, so the keepsake was downloaded.");
  }
});
$("#export-backup").addEventListener("click", exportDraftBackup);
$("#saved-search").addEventListener("input", renderSavedList);
$("#import-backup").addEventListener("change", (event) => {
  importDraftBackup(event.target.files?.[0]);
  event.target.value = "";
});
function enableRadioKeyboard(selector, select) {
  const buttons = $(selector);
  buttons.forEach((button, index) => button.addEventListener("keydown", (event) => {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1) + buttons.length) % buttons.length;
    const next = buttons[nextIndex];
    select(next.dataset.format || next.dataset.theme);
    next.focus();
  }));
}
$(".experience-option").forEach((button) => button.addEventListener("click", () => setFormat(button.dataset.format)));
enableRadioKeyboard(".experience-option", setFormat);
enableRadioKeyboard(".theme-option", (theme) => { themeWasChosen = true; setTheme(theme); });
$("#local-ai-button").addEventListener("click", loadLocalWriter);
$("#saved-open").addEventListener("click", openSaved);
$("#close-editor").addEventListener("click", closeEditor);
$("#close-saved").addEventListener("click", closeSaved);
$("#save-draft").addEventListener("click", saveCurrentDraft);
$("#export-site").addEventListener("click", downloadCurrentDraft);
$("#sound-toggle").addEventListener("click", setSoundState);
$("#preview-expand").addEventListener("click", () => {
  $editorModal.classList.toggle("expanded-preview");
  showToast($editorModal.classList.contains("expanded-preview") ? "Preview expanded." : "Preview returned to editor.");
});
$("#letter-edit").addEventListener("input", () => { updateLetterCount(); refreshPreview(); });
$("#writing-maximize").addEventListener("click", () => setWritingMode(!$editorModal.classList.contains("writing-maximized")));
$("#signature-edit").addEventListener("input", refreshPreview);
["#detail-one", "#detail-two", "#detail-three", "#track-title", "#track-artist", "#track-url", "#surprise-question", "#surprise-answer", "#reveal-note-edit"].forEach((selector) => $(selector).addEventListener("input", refreshPreview));
$("#photo-upload").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file || !currentDraft) return;
  if (file.size > 6 * 1024 * 1024) {
    showToast("Choose a photo under 6 MB for a smaller keepsake file.");
    event.target.value = "";
    return;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: true });
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let photo = canvas.toDataURL("image/webp", 0.82);
    if (!photo.startsWith("data:image/webp,") || photo.length > 2200000) {
      const jpegScale = photo.length > 2200000 ? Math.min(1, 1100 / Math.max(canvas.width, canvas.height)) : 1;
      const jpegCanvas = document.createElement("canvas");
      jpegCanvas.width = Math.max(1, Math.round(canvas.width * jpegScale));
      jpegCanvas.height = Math.max(1, Math.round(canvas.height * jpegScale));
      const jpegContext = jpegCanvas.getContext("2d");
      jpegContext.fillStyle = "#eee5df";
      jpegContext.fillRect(0, 0, jpegCanvas.width, jpegCanvas.height);
      jpegContext.drawImage(bitmap, 0, 0, jpegCanvas.width, jpegCanvas.height);
      photo = jpegCanvas.toDataURL("image/jpeg", 0.76);
    }
    bitmap.close?.();
    if (photo.length > 2200000) throw new Error("Photo could not be compressed enough");
    currentDraft.photo = photo;
    $("#photo-state").textContent = "Photo included · resized privately on this device";
    $("#photo-clear").hidden = false;
    refreshPreview();
  } catch (error) {
    console.warn("Photo could not be prepared", error);
    $("#photo-state").textContent = "Photo could not be prepared. Try a smaller image.";
    event.target.value = "";
    showToast("Try a smaller photo to keep your keepsake easy to save.");
  }
});
$prompt.addEventListener("input", () => {
  $("#char-count").textContent = $prompt.value.length + " / 2000";
  if (!$error.hidden) $error.hidden = true;
});
$(".seed-chip, .prompt-seed").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.format) setFormat(button.dataset.format);
    $prompt.value = button.dataset.prompt || "";
    $("#char-count").textContent = $prompt.value.length + " / 2000";
    $prompt.focus();
    $("#studio").scrollIntoView({ behavior: "smooth", block: "start" });
  });
});
$(".theme-option").forEach((button) => button.addEventListener("click", () => { themeWasChosen = true; setTheme(button.dataset.theme); }));
$$(".control-tab").forEach((button) => {
  button.addEventListener("click", () => {
    $$(".control-tab").forEach((tab) => {
      const active = tab === button;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    $("#tab-words").hidden = button.dataset.tab !== "words";
    $("#tab-details").hidden = button.dataset.tab !== "details";
  });
});
$$(".device-button").forEach((button) => {
  button.addEventListener("click", () => {
    $$(".device-button").forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    $("#editor-modal .editor-body").classList.toggle("phone-mode", button.dataset.device === "mobile");
  });
});
$("#mobile-menu").addEventListener("click", () => {
  const expanded = $(".topnav").classList.toggle("open");
  $("#mobile-menu").setAttribute("aria-expanded", String(expanded));
  $("#mobile-menu").setAttribute("aria-label", expanded ? "Close navigation" : "Open navigation");
});
$(".topnav a").forEach((link) => link.addEventListener("click", () => {
  $(".topnav").classList.remove("open");
  $("#mobile-menu").setAttribute("aria-expanded", "false");
  $("#mobile-menu").setAttribute("aria-label", "Open navigation");
}));
$editorModal.addEventListener("click", (event) => {
  if (event.target === $editorModal) closeEditor();
});
$savedModal.addEventListener("click", (event) => {
  if (event.target === $savedModal) closeSaved();
});
document.addEventListener("keydown", (event) => {
  const activeModal = !$editorModal.hidden ? $editorModal : !$savedModal.hidden ? $savedModal : null;
  if (event.key === "Tab" && activeModal) {
    const focusable = $('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),iframe,[tabindex]:not([tabindex="-1"])', activeModal)
      .filter((element) => !element.hidden && element.getClientRects().length);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !activeModal.contains(document.activeElement))) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !activeModal.contains(document.activeElement))) {
      event.preventDefault();
      first?.focus();
    }
  }
  if (event.key !== "Escape") return;
  if (!$editorModal.hidden && $editorModal.classList.contains("writing-maximized")) {
    setWritingMode(false);
    return;
  }
  if (!$editorModal.hidden) closeEditor();
  else if (!$savedModal.hidden) closeSaved();
});

function revealPageElements() {
  const targets = $(".hero-copy, .hero-art-wrap, .section-heading, .formats-area, .studio-grid, .inspiration-heading, .inspiration-card, .how-intro, .how-step, .site-footer");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
    targets.forEach((target) => target.classList.add("is-visible"));
    return;
  }
  targets.forEach((target) => target.classList.add("rise-in"));
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -35px 0px" });
  targets.forEach((target) => observer.observe(target));
}

function addHeroDepthMotion() {
  const art = $("#hero-art");
  if (!art || !window.matchMedia("(hover:hover) and (pointer:fine)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  art.addEventListener("pointermove", (event) => {
    const bounds = art.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    art.style.transform = "rotateY(" + (-5 + x * 8).toFixed(1) + "deg) rotateX(" + (2 - y * 5).toFixed(1) + "deg)";
  });
  art.addEventListener("pointerleave", () => { art.style.transform = ""; });
}

revealPageElements();
addHeroDepthMotion();
setTheme(selectedTheme);
setFormat(selectedFormat);
updateDraftCount();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("Dearly offline shell unavailable", error));
  });
}