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

const themeNames = {
  celestial: "Celestial",
  garden: "Garden",
  sunset: "Golden hour",
  cinema: "After hours"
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
    ["garden", /\\b(flowers?|garden|plants?|grow|forest|picnic|spring|nature)\\b/g],
    ["sunset", /\\b(sunset|sunrise|beach|summer|road ?trip|warm|golden|vacation)\\b/g],
    ["cinema", /\\b(movie|film|cinema|theatre|theater|jazz|music|song|concert|album|dance|record)\\b/g],
    ["celestial", /\\b(stars?|moon|night|space|sky|dream|universe|midnight)\\b/g]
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
  return { prompt, name, occasion, signature, theme, mood: $mood.value };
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
    note,
    details: ["", "", ""],
    photo: "",
    createdAt: new Date().toISOString()
  };
}

function renderExport(draft) {
  const name = safeText(draft.name);
  const occasion = safeText(draft.occasion);
  const signature = safeText(draft.signature || "With all my love");
  const note = safeText(draft.note).replace(/\r?\n/g, "<br>");
  const details = (draft.details || []).filter((item) => String(item || "").trim());
  const cards = details.length
    ? '<section class="moments"><p class="eyebrow">LITTLE THINGS, ALWAYS</p><h2>The moments I keep.</h2><div class="moment-grid">' +
      details.map((item, index) => '<article class="moment"><span>0' + (index + 1) + '</span><p>' + safeText(item) + '</p></article>').join("") +
      '</div></section>'
    : '<section class="moments"><p class="eyebrow">A NOTE TO KEEP</p><h2>For whenever you need it.</h2><p class="closing-copy">Come back to this little corner of the internet whenever you need a reminder of how loved you are.</p></section>';
  const photoStyle = draft.photo ? ' style="--keepsake-photo:url(&quot;' + safeText(draft.photo) + '&quot;)"' : "";
  const theme = safeText(String(draft.theme || "celestial").toLowerCase());
  const title = "A little world for " + draft.name;
  const photoBlock = draft.photo
    ? '<figure class="photo-frame"><img src="' + safeText(draft.photo) + '" alt="A favorite photo of ' + name + '"><figcaption>One of my favorite memories.</figcaption></figure>'
    : "";
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="theme-color" content="#11111b">\n<title>' + safeText(title) + '</title>\n<style>\n' +
    '*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#10111a;color:#f6efe8;font-family:Georgia,"Times New Roman",serif;overflow-x:hidden}.page{min-height:100vh;position:relative;isolation:isolate;--a:#eeb8c1;--b:#b6a6dc;--glow:#9d779f}.page.theme-garden{--a:#e0c9a7;--b:#9db6a0;--glow:#527d71}.page.theme-sunset{--a:#ffd1ad;--b:#e68f91;--glow:#d27771}.page.theme-cinema{--a:#e3b6ac;--b:#9884ad;--glow:#936178}.backdrop{position:absolute;inset:0;z-index:-2;background:radial-gradient(ellipse at 50% 22%,color-mix(in srgb,var(--glow) 38%,transparent),transparent 50%),radial-gradient(ellipse at 82% 73%,rgba(91,80,122,.2),transparent 40%),linear-gradient(155deg,#161725,#0e1019 62%,#17121b)}.backdrop:after{content:"";position:absolute;inset:0;opacity:.12;background-image:radial-gradient(#fff 0.6px,transparent .8px);background-size:37px 37px;mask-image:linear-gradient(transparent,#000 20%,#000 75%,transparent)}.wrap{width:min(1050px,calc(100% - 40px));margin:auto}.nav{height:76px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,.11);font:10px Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#c2b8c0}.brand{font:italic 18px Georgia,serif;letter-spacing:-.03em;text-transform:none;color:#fff}.brand b{color:var(--a);font-weight:400}.nav-tag{font-size:8px;opacity:.75}.hero{min-height:610px;display:grid;place-items:center;text-align:center;position:relative;padding:78px 0 72px;overflow:hidden}.art{position:absolute;width:min(70vw,520px);aspect-ratio:1;border-radius:50%;top:55px;left:50%;transform:translateX(-50%);background:radial-gradient(circle at 33% 27%,rgba(255,231,224,.85),rgba(228,164,188,.44) 10%,rgba(113,91,137,.42) 33%,rgba(41,47,75,.12) 58%,transparent 69%);filter:saturate(.82);box-shadow:inset -26px -19px 56px rgba(8,10,24,.38),0 0 100px color-mix(in srgb,var(--glow) 25%,transparent);animation:float 9s ease-in-out infinite}.art:before,.art:after{content:"";position:absolute;left:50%;top:50%;width:122%;height:37%;border:1px solid color-mix(in srgb,var(--a) 58%,transparent);border-radius:50%;transform:translate(-50%,-50%) rotate(-24deg) rotateX(58deg);box-shadow:0 0 24px color-mix(in srgb,var(--glow) 22%,transparent)}.art:after{width:136%;height:46%;transform:translate(-50%,-50%) rotate(31deg) rotateX(62deg);border-color:color-mix(in srgb,var(--b) 45%,transparent)}.photo-glow{position:absolute;inset:12%;background-image:var(--keepsake-photo);background-size:cover;background-position:center;border-radius:50%;opacity:.56;mix-blend-mode:screen;mask-image:radial-gradient(circle,#000 28%,transparent 67%)}.hero-content{position:relative;z-index:1;margin-top:76px}.eyebrow{font:9px Arial,sans-serif;text-transform:uppercase;letter-spacing:.22em;color:var(--a)}h1{font-size:clamp(54px,10vw,102px);font-weight:400;letter-spacing:-.075em;line-height:.92;margin:22px 0 16px;text-shadow:0 12px 34px rgba(0,0,0,.24)}h1 em{font-weight:400;color:var(--a)}.subline{font:12px/1.8 Arial,sans-serif;letter-spacing:.06em;color:#c4bac7;max-width:420px;margin:0 auto}.open-note{margin-top:35px;border:1px solid color-mix(in srgb,var(--a) 67%,transparent);background:rgba(20,17,28,.32);padding:12px 17px;color:#f3e5e0;text-transform:uppercase;font:9px Arial,sans-serif;letter-spacing:.14em;cursor:pointer;transition:all .2s}.open-note:hover{background:var(--a);color:#201822;transform:translateY(-2px)}.scroll-mark{position:absolute;bottom:20px;left:50%;transform:translateX(-50%);font:7px Arial,sans-serif;letter-spacing:.16em;color:#918998}.section{padding:83px 0;border-top:1px solid rgba(255,255,255,.1)}.letter-layout{display:grid;grid-template-columns:.68fr 1fr;gap:10%;align-items:start}.section-kicker{font:9px Arial,sans-serif;letter-spacing:.19em;text-transform:uppercase;color:var(--a)}h2{font-weight:400;font-size:clamp(37px,5vw,58px);letter-spacing:-.055em;line-height:1.02;margin:13px 0}.section-lede{font:11px/1.8 Arial,sans-serif;color:#aaa3b0;max-width:280px}.letter{font-size:clamp(16px,1.8vw,20px);line-height:1.85;color:#e5dadb;white-space:normal}.letter::first-letter{font-size:1.55em;color:var(--a)}.sign{font-style:italic;color:var(--a);margin-top:23px}.photo-frame{margin:40px auto 0;width:min(600px,100%);padding:11px 11px 8px;background:#e9dcd3;transform:rotate(-1deg);box-shadow:0 18px 44px rgba(0,0,0,.28)}.photo-frame img{display:block;width:100%;max-height:420px;object-fit:cover}.photo-frame figcaption{text-align:center;color:#65525b;padding:9px 0 3px;font:italic 12px Georgia,serif}.moments{text-align:center;padding-bottom:85px}.moments h2{margin:16px auto 28px}.moment-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;text-align:left}.moment{min-height:148px;border:1px solid rgba(255,255,255,.13);background:rgba(255,255,255,.025);padding:17px;position:relative;overflow:hidden}.moment:after{content:"";position:absolute;width:110px;height:110px;right:-52px;bottom:-56px;border-radius:50%;background:var(--glow);opacity:.15;filter:blur(15px)}.moment span{font:8px Arial,sans-serif;letter-spacing:.14em;color:var(--a)}.moment p{font-size:18px;line-height:1.4;margin:17px 0 0}.closing-copy{max-width:430px;margin:0 auto;color:#b7afba;font:12px/1.8 Arial,sans-serif}.reveal-wrap{text-align:center;padding:15px 0 90px}.reveal{background:none;border:0;color:#cdb9cb;font:italic 14px Georgia,serif;cursor:pointer;padding:8px 15px}.reveal:hover{color:#fff}.reveal-note{max-width:490px;margin:10px auto 0;padding:25px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);font-size:18px;line-height:1.6;opacity:0;transform:translateY(8px);transition:.45s;pointer-events:none}.reveal-note.open{opacity:1;transform:none}.end{border-top:1px solid rgba(255,255,255,.1);padding:24px 0 31px;display:flex;justify-content:space-between;color:#928c98;font:8px Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase}.sound{position:fixed;right:15px;bottom:15px;border:1px solid rgba(255,255,255,.16);background:rgba(11,11,19,.56);backdrop-filter:blur(8px);border-radius:30px;padding:10px 12px;color:#ded1d7;font:9px Arial,sans-serif;cursor:pointer}.sound:hover{border-color:var(--a)}@keyframes float{0%,100%{transform:translateX(-50%) translateY(0)}50%{transform:translateX(-50%) translateY(-11px)}}@media(max-width:650px){.wrap{width:calc(100% - 30px)}.nav{height:62px}.hero{min-height:560px;padding-top:50px}.art{width:95vw;top:65px}.hero-content{margin-top:82px}h1{font-size:clamp(53px,15vw,80px)}.section{padding:59px 0}.letter-layout{grid-template-columns:1fr;gap:25px}.moment-grid{grid-template-columns:1fr}.moment{min-height:95px}.moment p{margin-top:11px}.end{font-size:7px;gap:8px}.sound{right:9px;bottom:9px}}\n' +
    '</style>\n</head>\n<body>\n<div class="page theme-' + theme + '"' + photoStyle + '><div class="backdrop"></div><div class="wrap"><header class="nav"><span class="brand">a little world<b>.</b></span><span class="nav-tag">MADE FOR ONE</span></header><main><section class="hero"><div class="art"><div class="photo-glow"></div></div><div class="hero-content"><p class="eyebrow">' + occasion + '</p><h1>For <em>' + name + '</em></h1><p class="subline">A little corner of the world, made to remind you how loved you are.</p><button class="open-note" onclick="document.getElementById(\'letter\').scrollIntoView({behavior:\'smooth\'})">Open your note&nbsp; ↗</button></div><span class="scroll-mark">A LITTLE WORLD TO EXPLORE &nbsp; ↓</span></section><section class="section letter-layout" id="letter"><div><p class="section-kicker">A NOTE, JUST FOR YOU</p><h2>Some things<br>deserve a place<br>to stay.</h2><p class="section-lede">Read this slowly. It was made with you in mind.</p></div><div class="letter">' + note + '<p class="sign">' + signature + '</p></div></section>' + photoBlock + '<section class="section moments"><p class="section-kicker">THE LITTLE THINGS THAT MAKE YOU, YOU</p><h2>Our favorite kind<br>of forever.</h2>' + cards + '</section><section class="reveal-wrap"><button class="reveal" onclick="this.nextElementSibling.classList.toggle(\'open\')">One more little thing&nbsp; ✦</button><div class="reveal-note">I hope you never forget: you make the world softer just by being in it.</div></section></main><footer class="end"><span>Made with all my heart</span><span>Keep this little world close</span></footer></div><button class="sound" id="sound" onclick="toggleSound()">♫ &nbsp; Ambient sound</button></div>\n<script>\nlet audioContext=null;let tones=[];let soundOn=false;function toggleSound(){if(soundOn){tones.forEach(function(t){try{t.stop()}catch(e){}});tones=[];soundOn=false;document.getElementById("sound").textContent="♫  Ambient sound";return}try{audioContext=audioContext||new(window.AudioContext||window.webkitAudioContext)();var master=audioContext.createGain();master.gain.value=.018;master.connect(audioContext.destination);[174.61,261.63,349.23].forEach(function(f,i){var o=audioContext.createOscillator();var g=audioContext.createGain();o.type=i===1?"sine":"triangle";o.frequency.value=f;o.detune.value=(i-1)*7;g.gain.value=i===2?.22:.36;o.connect(g);g.connect(master);o.start();tones.push(o)});soundOn=true;document.getElementById("sound").textContent="♫  Sound on"}catch(e){document.getElementById("sound").textContent="Sound unavailable"}}window.toggleSound=toggleSound;\n</script>\n</body>\n</html>';
}

function refreshPreview() {
  if (!currentDraft) return;
  currentDraft.note = $letterEdit.value;
  currentDraft.signature = $("#signature-edit").value.trim() || currentDraft.signature;
  currentDraft.details = [$("#detail-one").value, $("#detail-two").value, $("#detail-three").value];
  $preview.srcdoc = renderExport(currentDraft);
}

async function createKeepsake() {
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

function openEditor(draft) {
  currentDraft = { ...draft, details: [...(draft.details || ["", "", ""])], photo: draft.photo || "" };
  $("#editor-recipient").textContent = currentDraft.name;
  $("#letter-edit").value = currentDraft.note;
  $("#detail-one").value = currentDraft.details[0] || "";
  $("#detail-two").value = currentDraft.details[1] || "";
  $("#detail-three").value = currentDraft.details[2] || "";
  $("#signature-edit").value = currentDraft.signature || "";
  $("#photo-state").textContent = currentDraft.photo ? "Photo included · kept on this device" : "No photo added";
  $("#preview-url").textContent = shortSlug(currentDraft.name) + "-keepsake.html";
  $preview.srcdoc = renderExport(currentDraft);
  $editorModal.hidden = false;
  document.body.style.overflow = "hidden";
  $("#close-editor").focus();
}

function closeEditor() {
  $editorModal.hidden = true;
  document.body.style.overflow = "";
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
  if (!currentDraft) return;
  currentDraft.note = $("#letter-edit").value;
  currentDraft.signature = $("#signature-edit").value.trim() || currentDraft.signature;
  currentDraft.details = [$("#detail-one").value, $("#detail-two").value, $("#detail-three").value];
}

function downloadCurrentDraft() {
  if (!currentDraft) return;
  refreshDraftFromEditor();
  const html = renderExport(currentDraft);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = shortSlug(currentDraft.name) + "-little-world.html";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  showToast("Their little world is ready to share.");
}

function openSaved() {
  const drafts = readDrafts();
  const list = $("#saved-list");
  list.replaceChildren();
  if (!drafts.length) {
    const empty = document.createElement("div");
    empty.className = "saved-empty";
    empty.textContent = "Your saved keepsakes will be here. Create one to begin.";
    list.append(empty);
  } else {
    drafts.forEach((draft) => {
      const row = document.createElement("article");
      row.className = "saved-item";
      const thumb = document.createElement("span");
      thumb.className = "saved-thumb";
      const info = document.createElement("div");
      info.className = "saved-item-info";
      const name = document.createElement("strong");
      name.textContent = "A little world for " + draft.name;
      const meta = document.createElement("span");
      meta.textContent = (draft.occasion || "Keepsake") + " · " + (draft.updatedAt ? new Date(draft.updatedAt).toLocaleDateString() : "Saved locally");
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = "Open";
      open.addEventListener("click", () => {
        $savedModal.hidden = true;
        openEditor(draft);
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Delete";
      remove.addEventListener("click", () => {
        writeDrafts(readDrafts().filter((item) => item.id !== draft.id));
        openSaved();
      });
      info.append(name, meta);
      row.append(thumb, info, open, remove);
      list.append(row);
    });
  }
  $savedModal.hidden = false;
  document.body.style.overflow = "hidden";
  $("#close-saved").focus();
}

function setSoundState() {
  try {
    const button = $("#sound-toggle");
    const child = $preview.contentWindow;
    if (child && typeof child.toggleSound === "function") {
      child.toggleSound();
      const isOn = child.document.querySelector("#sound")?.textContent.includes("Sound on");
      button.innerHTML = "♫ <span>" + (isOn ? "Sound on" : "Sound off") + "</span>";
    }
  } catch {
    showToast("Sound is available in the downloaded keepsake page.");
  }
}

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
$("#local-ai-button").addEventListener("click", loadLocalWriter);
$("#saved-open").addEventListener("click", openSaved);
$("#close-editor").addEventListener("click", closeEditor);
$("#close-saved").addEventListener("click", () => {
  $savedModal.hidden = true;
  document.body.style.overflow = "";
});
$("#save-draft").addEventListener("click", saveCurrentDraft);
$("#export-site").addEventListener("click", downloadCurrentDraft);
$("#sound-toggle").addEventListener("click", setSoundState);
$("#preview-expand").addEventListener("click", () => {
  $editorModal.classList.toggle("expanded-preview");
  showToast($editorModal.classList.contains("expanded-preview") ? "Preview expanded." : "Preview returned to editor.");
});
$("#letter-edit").addEventListener("input", refreshPreview);
$("#signature-edit").addEventListener("input", refreshPreview);
["#detail-one", "#detail-two", "#detail-three"].forEach((selector) => $(selector).addEventListener("input", refreshPreview));
$("#photo-upload").addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 6 * 1024 * 1024) {
    showToast("Choose a photo under 6 MB for a smaller keepsake file.");
    event.target.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    currentDraft.photo = String(reader.result || "");
    $("#photo-state").textContent = "Photo included · kept on this device";
    refreshPreview();
  };
  reader.readAsDataURL(file);
});
$prompt.addEventListener("input", () => {
  $("#char-count").textContent = $prompt.value.length + " / 1200";
  if (!$error.hidden) $error.hidden = true;
});
$$(".seed-chip").forEach((button) => {
  button.addEventListener("click", () => {
    $prompt.value = button.dataset.prompt || "";
    $("#char-count").textContent = $prompt.value.length + " / 1200";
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
$("#mobile-menu").addEventListener("click", () => $(".topnav").classList.toggle("open"));
$$(".topnav a").forEach((link) => link.addEventListener("click", () => $(".topnav").classList.remove("open")));
[$editorModal, $savedModal].forEach((modal) => modal.addEventListener("click", (event) => {
  if (event.target !== modal) return;
  modal.hidden = true;
  document.body.style.overflow = "";
}));
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!$editorModal.hidden) closeEditor();
  if (!$savedModal.hidden) {
    $savedModal.hidden = true;
    document.body.style.overflow = "";
  }
});

setTheme(selectedTheme);
updateDraftCount();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("Dearly offline shell unavailable", error));
  });
}