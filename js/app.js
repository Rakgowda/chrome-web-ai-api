// Chrome Built-in AI Playground
// Covers: Prompt (LanguageModel), Summarizer, Translator, LanguageDetector,
// Writer, Rewriter and Proofreader APIs.

const $ = (sel, root = document) => root.querySelector(sel);
const LANG = 'en';

const APIS = {
  LanguageModel: { opts: () => ({ expectedInputs: [{ type: 'text', languages: [LANG] }], expectedOutputs: [{ type: 'text', languages: [LANG] }] }) },
  Summarizer: { opts: () => ({ expectedInputLanguages: [LANG], outputLanguage: LANG }) },
  Translator: { opts: () => ({ sourceLanguage: 'en', targetLanguage: 'es' }) },
  LanguageDetector: { opts: () => ({}) },
  Writer: { opts: () => ({ expectedInputLanguages: [LANG], outputLanguage: LANG }) },
  Rewriter: { opts: () => ({ expectedInputLanguages: [LANG], outputLanguage: LANG }) },
  Proofreader: { opts: () => ({ expectedInputLanguages: [LANG] }) },
};

const getApi = (name) => globalThis[name];

// ---------- UI helpers ----------

const errorEl = $('#error');
function showError(err) {
  if (!err) { errorEl.hidden = true; errorEl.textContent = ''; return; }
  if (err.name === 'AbortError') return;
  console.error(err);
  let msg = err.message || String(err);
  if (err.name === 'NotAllowedError') msg += ' (the model download must start from a click, so try the button again)';
  if (err.name === 'QuotaExceededError') msg += ' (input is too long for this model)';
  errorEl.textContent = `${err.name || 'Error'}: ${msg}`;
  errorEl.hidden = false;
}

const progressEl = $('#progress');
const progressBar = $('#progress-bar');
const progressLabel = $('#progress-label');
function monitorFor(label) {
  return (m) => {
    m.addEventListener('downloadprogress', (e) => {
      progressEl.hidden = false;
      progressLabel.textContent = `Downloading ${label} model… ${Math.round(e.loaded * 100)}%`;
      progressBar.value = e.loaded;
      if (e.loaded >= 1) setTimeout(() => { progressEl.hidden = true; refreshStatus(); }, 800);
    });
  };
}

function requireApi(name) {
  const api = getApi(name);
  if (!api) throw new Error(`${name} API is not available in this browser. Check chrome://flags and the footer notes.`);
  return api;
}

/** Runs an async task for a panel: toggles busy state and wires the Stop button. */
async function runTask(panel, fn) {
  const primary = panel.querySelectorAll('button.primary');
  const stop = panel.querySelector('button.stop');
  const ctrl = new AbortController();
  showError(null);
  primary.forEach((b) => (b.disabled = true));
  if (stop) { stop.disabled = false; stop.onclick = () => ctrl.abort(); }
  try {
    await fn(ctrl.signal);
  } catch (err) {
    showError(err);
  } finally {
    primary.forEach((b) => (b.disabled = false));
    if (stop) { stop.disabled = true; stop.onclick = null; }
  }
}

/**
 * Consumes a streaming response into an element. Current Chrome yields deltas;
 * older builds yielded the cumulative text, so both are handled.
 */
async function streamInto(stream, el) {
  let text = '';
  for await (const chunk of stream) {
    text = text && chunk.startsWith(text) ? chunk : text + chunk;
    el.textContent = text;
    el.closest('.chat')?.scrollTo({ top: 1e9 });
  }
  return text;
}

/** Caches one instance per API and recreates it when its options change. */
const instances = new Map();
async function getInstance(name, options, signal) {
  const key = JSON.stringify(options);
  const cached = instances.get(name);
  if (cached && cached.key === key) return cached.instance;
  cached?.instance.destroy?.();
  instances.delete(name);
  const api = requireApi(name);
  const availability = await api.availability(options);
  if (availability === 'unavailable') {
    throw new Error(`${name} is unavailable for these options on this device.`);
  }
  const instance = await api.create({ ...options, signal, monitor: monitorFor(name) });
  instances.set(name, { key, instance });
  refreshStatus();
  return instance;
}

// ---------- Status ----------

async function refreshStatus() {
  const list = $('#status-list');
  const items = await Promise.all(Object.entries(APIS).map(async ([name, { opts }]) => {
    const api = getApi(name);
    let state = 'missing';
    if (api?.availability) {
      try { state = await api.availability(opts()); } catch { state = 'unavailable'; }
    }
    const li = document.createElement('li');
    li.className = `s-${state}`;
    li.textContent = `${name}: ${state === 'missing' ? 'not supported' : state}`;
    return li;
  }));
  list.replaceChildren(...items);

  const warn = $('#env-warning');
  if (!isSecureContext) {
    warn.textContent = 'This page must be served over HTTPS or from localhost for the built-in AI APIs to be exposed.';
    warn.hidden = false;
  } else if (items.every((li) => li.classList.contains('s-missing'))) {
    warn.textContent = 'No built-in AI APIs were found. Use desktop Chrome 138+ and enable the flags listed in the README.';
    warn.hidden = false;
  } else {
    warn.hidden = true;
  }
}

// ---------- Tabs ----------

const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(id) {
  if (!$(`#tab-${id}`)) id = 'prompt';
  for (const t of tabs) {
    const on = t.dataset.tab === id;
    t.setAttribute('aria-selected', on);
    $(`#tab-${t.dataset.tab}`).hidden = !on;
  }
  localStorage.setItem('tab', id);
  showError(null);
}
tabs.forEach((t) => t.addEventListener('click', () => selectTab(t.dataset.tab)));
selectTab(localStorage.getItem('tab') || 'prompt');

// Ctrl/Cmd+Enter runs the panel's primary action.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.target.tagName !== 'TEXTAREA') return;
  e.preventDefault();
  const form = e.target.closest('form');
  if (form) form.requestSubmit();
  else e.target.closest('.panel')?.querySelector('button.primary:not(:disabled)')?.click();
});

// ---------- Prompt API ----------

const promptPanel = $('#tab-prompt');
const chat = $('#chat');
const pTemp = $('#p-temp');
const pTopK = $('#p-topk');

async function initPromptDefaults() {
  const LM = getApi('LanguageModel');
  try {
    const p = await LM?.params?.();
    if (p) {
      pTemp.value = p.defaultTemperature; pTemp.max = p.maxTemperature;
      pTopK.value = p.defaultTopK; pTopK.max = p.maxTopK;
      return;
    }
  } catch { /* fall through */ }
  pTemp.value = 1; pTopK.value = 3;
}

function promptOptions() {
  const system = $('#p-system').value.trim();
  const opts = { ...APIS.LanguageModel.opts() };
  if (system) opts.initialPrompts = [{ role: 'system', content: system }];
  // temperature and topK must be given together or not at all.
  const temperature = parseFloat(pTemp.value);
  const topK = parseInt(pTopK.value, 10);
  if (Number.isFinite(temperature) && Number.isFinite(topK)) Object.assign(opts, { temperature, topK });
  return opts;
}

function addMessage(role, text = '') {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  div.textContent = text;
  chat.append(div);
  chat.scrollTo({ top: 1e9 });
  return div;
}

function updateUsage(session) {
  const used = session.inputUsage ?? session.tokensSoFar;
  const quota = session.inputQuota ?? session.maxTokens;
  $('#p-usage').textContent = used != null && quota ? `Context: ${used} / ${quota} tokens` : '';
}

function resetPromptSession() {
  instances.get('LanguageModel')?.instance.destroy?.();
  instances.delete('LanguageModel');
  chat.replaceChildren();
  $('#p-usage').textContent = '';
}

$('#p-reset').addEventListener('click', resetPromptSession);
// Changing the session settings starts a new conversation.
for (const el of [$('#p-system'), pTemp, pTopK]) el.addEventListener('change', resetPromptSession);

$('#p-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#p-input');
  const text = input.value.trim();
  if (!text) return;
  runTask(promptPanel, async (signal) => {
    const session = await getInstance('LanguageModel', promptOptions(), signal);
    addMessage('user', text);
    input.value = '';
    const out = addMessage('assistant', '…');
    try {
      const reply = await streamInto(session.promptStreaming(text, { signal }), out);
      if (!reply) out.textContent = '(empty response)';
    } catch (err) {
      if (err.name === 'AbortError') out.textContent += ' [stopped]';
      else out.remove();
      throw err;
    } finally {
      updateUsage(session);
    }
  });
});

// ---------- Summarizer ----------

$('#s-run').addEventListener('click', () => runTask($('#tab-summarizer'), async (signal) => {
  const text = $('#s-input').value.trim();
  if (!text) throw new Error('Enter some text to summarize.');
  const opts = {
    ...APIS.Summarizer.opts(),
    type: $('#s-type').value,
    format: $('#s-format').value,
    length: $('#s-length').value,
  };
  const context = $('#s-context').value.trim();
  if (context) opts.sharedContext = context;
  const s = await getInstance('Summarizer', opts, signal);
  const out = $('#s-output');
  out.textContent = '…';
  await streamInto(s.summarizeStreaming(text, { signal }), out);
}));

// ---------- Translator ----------

const LANGS = ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'ru', 'uk', 'tr', 'ar', 'hi', 'bn', 'kn', 'ta', 'te', 'mr', 'ja', 'ko', 'zh', 'zh-Hant', 'vi', 'th', 'id'];
const langName = new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' });
const label = (code) => { try { return `${langName.of(code)} (${code})`; } catch { return code; } };
const tSource = $('#t-source');
const tTarget = $('#t-target');
for (const sel of [tSource, tTarget]) {
  sel.append(...LANGS.map((c) => new Option(label(c), c)));
}
tSource.value = 'en';
tTarget.value = 'es';

$('#t-swap').addEventListener('click', () => {
  [tSource.value, tTarget.value] = [tTarget.value, tSource.value];
  const out = $('#t-output').textContent;
  if (out) { $('#t-input').value = out; $('#t-output').textContent = ''; }
});

$('#t-run').addEventListener('click', () => runTask($('#tab-translator'), async (signal) => {
  const text = $('#t-input').value.trim();
  if (!text) throw new Error('Enter some text to translate.');
  let sourceLanguage = tSource.value;
  const targetLanguage = tTarget.value;
  if (sourceLanguage === targetLanguage) throw new Error('Pick two different languages.');
  const t = await getInstance('Translator', { sourceLanguage, targetLanguage }, signal);
  const out = $('#t-output');
  out.textContent = '…';
  if (t.translateStreaming) await streamInto(t.translateStreaming(text, { signal }), out);
  else out.textContent = await t.translate(text, { signal });
}));

// ---------- Language Detector ----------

$('#d-run').addEventListener('click', () => runTask($('#tab-detector'), async (signal) => {
  const text = $('#d-input').value.trim();
  if (!text) throw new Error('Enter some text to detect.');
  const d = await getInstance('LanguageDetector', {}, signal);
  const results = (await d.detect(text, { signal })).slice(0, 5);
  const table = document.createElement('table');
  table.innerHTML = '<tr><th>Language</th><th>Confidence</th></tr>';
  for (const { detectedLanguage, confidence } of results) {
    const row = table.insertRow();
    row.insertCell().textContent = detectedLanguage === 'und' ? 'Undetermined' : label(detectedLanguage);
    row.insertCell().textContent = `${(confidence * 100).toFixed(1)}%`;
  }
  const out = $('#d-output');
  out.replaceChildren(table);
  // Convenience: send the detected language to the Translator.
  const top = results[0]?.detectedLanguage;
  if (top && LANGS.includes(top)) {
    const btn = document.createElement('button');
    btn.textContent = `Translate from ${label(top)}`;
    btn.style.marginTop = '8px';
    btn.onclick = () => { tSource.value = top; $('#t-input').value = text; selectTab('translator'); };
    out.append(btn);
  }
}));

// ---------- Writer ----------

$('#w-run').addEventListener('click', () => runTask($('#tab-writer'), async (signal) => {
  const task = $('#w-input').value.trim();
  if (!task) throw new Error('Describe what to write.');
  const opts = {
    ...APIS.Writer.opts(),
    tone: $('#w-tone').value,
    format: $('#w-format').value,
    length: $('#w-length').value,
  };
  const context = $('#w-context').value.trim();
  if (context) opts.sharedContext = context;
  const w = await getInstance('Writer', opts, signal);
  const out = $('#w-output');
  out.textContent = '…';
  await streamInto(w.writeStreaming(task, { signal }), out);
}));

// ---------- Rewriter ----------

$('#r-run').addEventListener('click', () => runTask($('#tab-rewriter'), async (signal) => {
  const text = $('#r-input').value.trim();
  if (!text) throw new Error('Enter text to rewrite.');
  const opts = {
    ...APIS.Rewriter.opts(),
    tone: $('#r-tone').value,
    format: $('#r-format').value,
    length: $('#r-length').value,
  };
  const r = await getInstance('Rewriter', opts, signal);
  const context = $('#r-context').value.trim();
  const out = $('#r-output');
  out.textContent = '…';
  await streamInto(r.rewriteStreaming(text, { signal, ...(context && { context }) }), out);
}));

// ---------- Proofreader ----------

function renderCorrections(text, corrections) {
  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const c of [...corrections].sort((a, b) => a.startIndex - b.startIndex)) {
    if (c.startIndex < pos) continue; // skip overlapping corrections
    frag.append(text.slice(pos, c.startIndex));
    const del = document.createElement('mark');
    del.className = 'fix';
    del.textContent = text.slice(c.startIndex, c.endIndex);
    const ins = document.createElement('ins');
    ins.className = 'fix';
    ins.textContent = c.correction;
    if (c.explanation) ins.title = c.explanation;
    frag.append(del, ins);
    pos = c.endIndex;
  }
  frag.append(text.slice(pos));
  return frag;
}

$('#pr-run').addEventListener('click', () => runTask($('#tab-proofreader'), async (signal) => {
  const text = $('#pr-input').value;
  if (!text.trim()) throw new Error('Enter text to proofread.');
  const p = await getInstance('Proofreader', APIS.Proofreader.opts(), signal);
  const { correctedInput, corrections = [] } = await p.proofread(text, { signal });
  const out = $('#pr-output');
  out.replaceChildren();
  if (!corrections.length) { out.textContent = 'No issues found.'; return; }
  const diff = document.createElement('p');
  diff.append(renderCorrections(text, corrections));
  const fixed = document.createElement('p');
  fixed.innerHTML = '<strong>Corrected:</strong> ';
  fixed.append(correctedInput);
  const apply = document.createElement('button');
  apply.textContent = 'Apply corrections';
  apply.onclick = () => { $('#pr-input').value = correctedInput; out.replaceChildren(); };
  out.append(`${corrections.length} correction(s):`, diff, fixed, apply);
}));

// ---------- Init ----------

initPromptDefaults();
refreshStatus();
