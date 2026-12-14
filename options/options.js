/* Copyright (c) 2026 Marco A. Villena
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { localize, t } from "../modules/i18n.js";
import {
  loadAll, saveSignatures, saveRules, saveSettings, newId, normalizeImport,
} from "../modules/storage.js";
import { findMatch, extractEmail } from "../modules/matcher.js";
import { escapeHtml, htmlToText, textToHtml, sanitizeHtml } from "../modules/convert.js";

const $ = (id) => document.getElementById(id);
const IMAGE_WARN_BYTES = 100 * 1024;
const IMPORT_MAX_BYTES = 20 * 1024 * 1024;

let data = { signatures: [], rules: [], settings: {} };
let selectedId = null;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

let statusTimer;
function flash(text) {
  $("status").textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => ($("status").textContent = ""), 2000);
}

function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

const sigName = (s) => s?.name?.trim() || t("sigUnnamed");

function fillSignatureSelect(select, value, { allowNone = false } = {}) {
  select.replaceChildren();
  if (allowNone) select.append(new Option(t("setDefaultNone"), ""));
  for (const s of data.signatures) select.append(new Option(sigName(s), s.id));
  select.value = value ?? "";
}

// ---------------------------------------------------------------------------
// Pestañas
// ---------------------------------------------------------------------------

function initTabs() {
  const tabs = document.querySelectorAll("nav [role=tab]");
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      for (const other of tabs) {
        const active = other === tab;
        other.setAttribute("aria-selected", String(active));
        $("tab-" + other.dataset.tab).hidden = !active;
      }
      if (tab.dataset.tab === "rules") renderRules();
      if (tab.dataset.tab === "settings") renderSettings();
    });
  }
}

// ---------------------------------------------------------------------------
// Firmas
// ---------------------------------------------------------------------------

const selected = () => data.signatures.find((s) => s.id === selectedId) || null;

function renderSignatureList() {
  const list = $("sig-list");
  list.replaceChildren();
  for (const s of data.signatures) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("aria-current", String(s.id === selectedId));
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = sigName(s);
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = s.format === "html" ? "HTML" : "TXT";
    btn.append(name, badge);
    btn.addEventListener("click", () => selectSignature(s.id));
    li.append(btn);
    list.append(li);
  }
}

function selectSignature(id) {
  selectedId = id;
  const s = selected();
  $("sig-form").hidden = !s;
  $("sig-empty").hidden = !!s;
  renderSignatureList();
  if (!s) return;
  $("sig-name").value = s.name;
  $("sig-format").value = s.format;
  $("sig-content").value = s.content;
  updateFormatUi();
  updatePreview();
}

function updateFormatUi() {
  const isHtml = $("sig-format").value === "html";
  $("img-tools").hidden = !isHtml;
  $("sig-preview-html").hidden = !isHtml;
  $("sig-preview-text").hidden = isHtml;
  $("sig-hint").textContent = t(isHtml ? "htmlHint" : "textHint");
}

function updatePreview() {
  const content = $("sig-content").value;
  if ($("sig-format").value === "html") {
    $("sig-preview-html").srcdoc =
      '<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;font-size:14px;margin:10px">' +
      sanitizeHtml(content);
  } else {
    $("sig-preview-text").textContent = content;
  }
}

const persistSignatures = debounce(async () => {
  await saveSignatures(data.signatures);
  flash(t("saved"));
}, 400);

function onSignatureEdited() {
  const s = selected();
  if (!s) return;
  s.name = $("sig-name").value;
  s.format = $("sig-format").value;
  s.content = $("sig-content").value;
  s.updatedAt = Date.now();
  renderSignatureList();
  updatePreview();
  persistSignatures();
}

function onFormatChanged() {
  const s = selected();
  const target = $("sig-format").value;
  const content = $("sig-content").value;
  if (s && content.trim() && s.format !== target && confirm(t("sigConvertConfirm"))) {
    $("sig-content").value = target === "text" ? htmlToText(content) : textToHtml(content);
  }
  updateFormatUi();
  onSignatureEdited();
}

async function createSignature(base) {
  const s = {
    id: newId(),
    name: base ? `${base.name} (${t("copySuffix")})` : t("sigNewName"),
    format: base?.format ?? "html",
    content: base?.content ?? "",
    updatedAt: Date.now(),
  };
  data.signatures.push(s);
  await saveSignatures(data.signatures);
  selectSignature(s.id);
  $("sig-name").focus();
  $("sig-name").select();
}

async function deleteSignature() {
  const s = selected();
  if (!s || !confirm(t("sigConfirmDelete"))) return;
  data.signatures = data.signatures.filter((x) => x.id !== s.id);
  data.rules = data.rules.filter((r) => r.signatureId !== s.id);
  if (data.settings.defaultSignatureId === s.id) data.settings.defaultSignatureId = null;
  await Promise.all([saveSignatures(data.signatures), saveRules(data.rules), saveSettings(data.settings)]);
  selectSignature(data.signatures[0]?.id ?? null);
  flash(t("deleted"));
}

function insertAtCursor(text) {
  const ta = $("sig-content");
  ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, "end");
  ta.focus();
  onSignatureEdited();
}

function imageTag(src) {
  const alt = $("img-alt").value.trim();
  const width = parseInt($("img-width").value, 10);
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"` +
    (width > 0 ? ` width="${width}"` : "") + ' style="border:0">';
}

function initSignatures() {
  $("sig-new").addEventListener("click", () => createSignature());
  $("sig-duplicate").addEventListener("click", () => selected() && createSignature(selected()));
  $("sig-delete").addEventListener("click", deleteSignature);
  $("sig-name").addEventListener("input", onSignatureEdited);
  $("sig-content").addEventListener("input", onSignatureEdited);
  $("sig-format").addEventListener("change", onFormatChanged);
  $("sig-form").addEventListener("submit", (e) => e.preventDefault());

  // Tab inserta tabulación en el editor de código
  $("sig-content").addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      insertAtCursor("  ");
    }
  });

  $("img-insert-url").addEventListener("click", () => {
    const url = $("img-url").value.trim();
    if (!/^https?:\/\//i.test(url)) {
      alert(t("imgInvalidUrl"));
      return;
    }
    insertAtCursor(imageTag(url));
    $("img-url").value = "";
  });

  $("img-file").addEventListener("change", () => {
    const file = $("img-file").files[0];
    $("img-file").value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert(t("imgNotImage"));
      return;
    }
    if (file.size > IMAGE_WARN_BYTES && !confirm(t("imgTooBig"))) return;
    const reader = new FileReader();
    reader.onload = () => insertAtCursor(imageTag(reader.result));
    reader.readAsDataURL(file);
  });
}

// ---------------------------------------------------------------------------
// Reglas
// ---------------------------------------------------------------------------

async function persistRules() {
  await saveRules(data.rules);
  flash(t("saved"));
  updateTest();
}

function renderRules() {
  const container = $("rules");
  container.replaceChildren();
  const noSigs = data.signatures.length === 0;
  $("rules-no-sigs").hidden = !noSigs;
  $("rule-new").disabled = noSigs;
  $("rules-empty").hidden = data.rules.length > 0 || noSigs;

  data.rules.forEach((rule, index) => {
    const node = $("rule-template").content.firstElementChild.cloneNode(true);
    localize(node);
    node.classList.toggle("disabled", !rule.enabled);

    const select = node.querySelector(".rule-signature");
    fillSignatureSelect(select, rule.signatureId);
    select.addEventListener("change", () => {
      rule.signatureId = select.value;
      persistRules();
    });

    const enabled = node.querySelector(".rule-enabled");
    enabled.checked = rule.enabled;
    enabled.addEventListener("change", () => {
      rule.enabled = enabled.checked;
      node.classList.toggle("disabled", !rule.enabled);
      persistRules();
    });

    const move = (delta) => {
      const target = index + delta;
      if (target < 0 || target >= data.rules.length) return;
      [data.rules[index], data.rules[target]] = [data.rules[target], data.rules[index]];
      persistRules();
      renderRules();
    };
    node.querySelector(".rule-up").disabled = index === 0;
    node.querySelector(".rule-down").disabled = index === data.rules.length - 1;
    node.querySelector(".rule-up").addEventListener("click", () => move(-1));
    node.querySelector(".rule-down").addEventListener("click", () => move(1));
    node.querySelector(".rule-delete").addEventListener("click", () => {
      if (!confirm(t("ruleConfirmDelete"))) return;
      data.rules.splice(index, 1);
      persistRules();
      renderRules();
    });

    const chips = node.querySelector(".chips");
    const renderChips = () => {
      chips.replaceChildren();
      rule.patterns.forEach((pattern, i) => {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = pattern;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "×";
        remove.title = t("rulePatternRemove");
        remove.addEventListener("click", () => {
          rule.patterns.splice(i, 1);
          renderChips();
          persistRules();
        });
        chip.append(remove);
        chips.append(chip);
      });
    };
    renderChips();

    const input = node.querySelector(".rule-pattern");
    const add = () => {
      const values = input.value.split(/[\s,;]+/).map((v) => v.trim().toLowerCase()).filter(Boolean);
      if (!values.length) return;
      for (const v of values) if (!rule.patterns.includes(v)) rule.patterns.push(v);
      input.value = "";
      renderChips();
      persistRules();
      input.focus();
    };
    node.querySelector(".rule-add").addEventListener("click", add);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        add();
      }
    });

    container.append(node);
  });
}

function updateTest() {
  const out = $("test-result");
  const raw = $("test-email").value.trim();
  if (!raw) {
    out.textContent = "";
    return;
  }
  const email = extractEmail(raw);
  const m = findMatch(email, data.rules, data.signatures, data.settings.defaultSignatureId);
  if (!m.signature) out.textContent = t("testResultNone");
  else if (m.isDefault) out.textContent = `${t("testResultPrefix")} ${sigName(m.signature)} (${t("testByDefault")})`;
  else out.textContent = `${t("testResultPrefix")} ${sigName(m.signature)} — ${t("testByPattern")} ${m.pattern}`;
}

async function loadIdentitySuggestions() {
  try {
    const identities = await messenger.identities.list();
    const emails = [...new Set(identities.map((i) => i.email?.toLowerCase()).filter(Boolean))];
    const domains = [...new Set(emails.map((e) => "@" + e.split("@")[1]))];
    $("identity-suggestions").replaceChildren(...[...domains, ...emails].map((v) => new Option(v)));
    $("identity-emails").replaceChildren(...emails.map((v) => new Option(v)));
  } catch (e) {
    console.warn("[Signature Manager] No se pudieron leer las identidades:", e);
  }
}

function initRules() {
  $("rule-new").addEventListener("click", async () => {
    if (!data.signatures.length) return;
    data.rules.push({ id: newId(), signatureId: selectedId ?? data.signatures[0].id, patterns: [], enabled: true });
    await persistRules();
    renderRules();
    $("rules").lastElementChild?.querySelector(".rule-pattern")?.focus();
  });
  $("test-email").addEventListener("input", updateTest);
}

// ---------------------------------------------------------------------------
// Ajustes
// ---------------------------------------------------------------------------

function renderSettings() {
  const form = $("settings-form");
  fillSignatureSelect($("set-default"), data.settings.defaultSignatureId, { allowNone: true });
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === "checkbox") el.checked = !!data.settings[el.name];
    else if (el.name !== "defaultSignatureId") el.value = data.settings[el.name];
  }
}

function initSettings() {
  $("settings-form").addEventListener("change", async (e) => {
    const el = e.target;
    if (!el.name) return;
    data.settings[el.name] = el.type === "checkbox" ? el.checked : el.value || null;
    await saveSettings(data.settings);
    flash(t("saved"));
  });
}

// ---------------------------------------------------------------------------
// Copia de seguridad
// ---------------------------------------------------------------------------

function initBackup() {
  $("backup-export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ version: 1, ...data }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `signature-manager-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  });

  $("backup-import").addEventListener("change", async () => {
    const file = $("backup-import").files[0];
    $("backup-import").value = "";
    if (!file || !confirm(t("backupImportConfirm"))) return;
    try {
      if (file.size > IMPORT_MAX_BYTES) throw new Error("too big");
      data = normalizeImport(JSON.parse(await file.text()));
      await Promise.all([saveSignatures(data.signatures), saveRules(data.rules), saveSettings(data.settings)]);
      selectSignature(data.signatures[0]?.id ?? null);
      renderRules();
      renderSettings();
      flash(t("backupImported"));
    } catch (e) {
      console.error(e);
      alert(t("backupInvalid"));
    }
  });
}

// ---------------------------------------------------------------------------

async function main() {
  localize();
  initTabs();
  initSignatures();
  initRules();
  initSettings();
  initBackup();
  data = await loadAll();
  selectSignature(data.signatures[0]?.id ?? null);
  loadIdentitySuggestions();
}

main();
