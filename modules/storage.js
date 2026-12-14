/* Copyright (c) 2026 Marco A. Villena
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Persistencia de firmas, reglas y ajustes en storage.local.

export const DEFAULT_SETTINGS = Object.freeze({
  autoInsert: true,
  // Direcciones que se comparan con las reglas:
  //   "both"       primer destinatario de Para y, si no coincide, el remitente
  //   "recipients" solo el primer destinatario de Para (se ignoran el resto, CC y CCO)
  //   "sender"     solo remitente
  matchOn: "both",
  defaultSignatureId: null,
  onReplyForward: "insert", // "insert" | "skip"
  position: "aboveQuote", // "aboveQuote" | "bottom"
  separator: true, // añade "-- " antes de la firma
  removeNative: true, // quita la firma nativa de Thunderbird al insertar la nuestra
});

export function newId() {
  return crypto.randomUUID();
}

const ENUMS = {
  matchOn: ["both", "recipients", "sender"],
  onReplyForward: ["insert", "skip"],
  position: ["aboveQuote", "bottom"],
};

/** Devuelve solo ajustes conocidos y con valores válidos (el resto, por defecto). */
export function sanitizeSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = { ...DEFAULT_SETTINGS };
  for (const key of ["autoInsert", "separator", "removeNative"]) {
    if (typeof src[key] === "boolean") out[key] = src[key];
  }
  for (const [key, allowed] of Object.entries(ENUMS)) {
    if (allowed.includes(src[key])) out[key] = src[key];
  }
  if (typeof src.defaultSignatureId === "string") out.defaultSignatureId = src.defaultSignatureId;
  return out;
}

export async function loadAll() {
  const data = await messenger.storage.local.get(["signatures", "rules", "settings"]);
  return {
    signatures: Array.isArray(data.signatures) ? data.signatures : [],
    rules: Array.isArray(data.rules) ? data.rules : [],
    settings: sanitizeSettings(data.settings),
  };
}

export function saveSignatures(signatures) {
  return messenger.storage.local.set({ signatures });
}

export function saveRules(rules) {
  return messenger.storage.local.set({ rules });
}

export function saveSettings(settings) {
  return messenger.storage.local.set({ settings });
}

/** Valida y normaliza un objeto importado; lanza un error si no es válido. */
export function normalizeImport(obj) {
  if (!obj || typeof obj !== "object" || !Array.isArray(obj.signatures)) {
    throw new Error("invalid");
  }
  const seen = new Set();
  const signatures = obj.signatures
    .filter((s) => s && typeof s.content === "string")
    .map((s) => {
      let id = typeof s.id === "string" && s.id.length <= 100 ? s.id : newId();
      if (seen.has(id)) id = newId();
      seen.add(id);
      return {
        id,
        name: String(s.name ?? "").slice(0, 200),
        format: s.format === "text" ? "text" : "html",
        content: s.content,
        updatedAt: Number(s.updatedAt) || Date.now(),
      };
    });
  const ids = new Set(signatures.map((s) => s.id));
  const rules = (Array.isArray(obj.rules) ? obj.rules : [])
    .filter((r) => r && ids.has(r.signatureId))
    .map((r) => ({
      id: typeof r.id === "string" ? r.id : newId(),
      signatureId: r.signatureId,
      patterns: Array.isArray(r.patterns)
        ? r.patterns.filter((p) => typeof p === "string").map((p) => p.trim().toLowerCase().slice(0, 320)).filter(Boolean)
        : [],
      enabled: r.enabled !== false,
    }));
  const settings = sanitizeSettings(obj.settings);
  if (!ids.has(settings.defaultSignatureId)) settings.defaultSignatureId = null;
  return { signatures, rules, settings };
}
