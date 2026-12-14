/* Copyright (c) 2026 Marco A. Villena
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Lógica central: registro del compose script, inserción automática y mensajería.

import { loadAll } from "./modules/storage.js";
import { extractEmail, findMatch } from "./modules/matcher.js";
import { htmlToText, textToHtml, sanitizeHtml } from "./modules/convert.js";

const SCRIPT_ID = "sigmgr-compose";
const SCRIPT_FILE = "compose/compose-script.js";

// ---------------------------------------------------------------------------
// Registro del script que se inyecta en cada ventana de redacción
// ---------------------------------------------------------------------------

async function ensureComposeScript() {
  try {
    const existing = await messenger.scripting.compose.getRegisteredScripts({ ids: [SCRIPT_ID] });
    if (!existing.length) {
      await messenger.scripting.compose.registerScripts([{ id: SCRIPT_ID, js: [SCRIPT_FILE] }]);
    }
  } catch (e) {
    console.error("[Signature Manager] No se pudo registrar el compose script:", e);
  }
}

/** Inyecta el script en una pestaña de redacción abierta antes de instalar la extensión. */
async function injectComposeScript(tabId) {
  try {
    await messenger.scripting.executeScript({ target: { tabId }, files: [SCRIPT_FILE] });
  } catch (e) {
    // Alternativa para versiones donde scripting.executeScript no admite pestañas de redacción.
    if (typeof messenger.tabs.executeScript !== "function") throw e;
    await messenger.tabs.executeScript(tabId, { file: "/" + SCRIPT_FILE });
  }
}

/** Envía un mensaje al compose script; si aún no está cargado, lo inyecta y reintenta. */
async function sendToCompose(tabId, message) {
  try {
    return await messenger.tabs.sendMessage(tabId, message);
  } catch {
    await injectComposeScript(tabId);
    return messenger.tabs.sendMessage(tabId, message);
  }
}

// ---------------------------------------------------------------------------
// Cálculo de la firma
// ---------------------------------------------------------------------------

async function senderEmail(details, identityId) {
  const id = identityId ?? details.identityId;
  if (identityId == null) {
    const fromField = extractEmail(typeof details.from === "string" ? details.from : "");
    if (fromField) return fromField;
  }
  if (id) {
    try {
      const identity = await messenger.identities.get(id);
      if (identity?.email) return identity.email.toLowerCase();
    } catch (e) {
      console.warn("[Signature Manager] Identidad no disponible:", e);
    }
  }
  return extractEmail(typeof details.from === "string" ? details.from : "");
}

/** Construye lo que el compose script necesita para insertar (o quitar) la firma. */
function buildPayload(details, signature, settings) {
  const payload = {
    signatureId: signature?.id ?? null,
    isPlainText: !!details.isPlainText,
    position: settings.position,
    separator: settings.separator,
    removeNative: settings.removeNative,
  };
  if (signature) {
    if (payload.isPlainText) {
      payload.text = signature.format === "html" ? htmlToText(signature.content) : signature.content;
    } else {
      payload.html = sanitizeHtml(signature.format === "html" ? signature.content : textToHtml(signature.content));
    }
  }
  return payload;
}

function skipForType(type, settings) {
  if (type === "draft" || type === "redirect") return true;
  return (type === "reply" || type === "forward") && settings.onReplyForward === "skip";
}

/**
 * Dirección del primer destinatario del campo Para. CC, CCO y el resto de
 * destinatarios no se tienen en cuenta. Si el primero es un contacto o lista de la
 * libreta sin dirección escrita, se devuelve null.
 */
function firstRecipientEmail(details) {
  const first = [].concat(details.to ?? [])[0];
  if (typeof first !== "string") return null;
  return extractEmail(first.split(",")[0]);
}

/** Firma que corresponde ahora mismo a la ventana, según el primer destinatario y/o el remitente. */
async function resolveSignature(details, { signatures, rules, settings }, identityId) {
  const mode = settings.matchOn;
  if (mode !== "sender") {
    const m = findMatch(firstRecipientEmail(details), rules, signatures, null);
    if (m.signature) return m.signature;
  }
  if (mode !== "recipients") {
    const m = findMatch(await senderEmail(details, identityId), rules, signatures, null);
    if (m.signature) return m.signature;
  }
  return signatures.find((s) => s.id === settings.defaultSignatureId) || null;
}

/**
 * Calcula la firma automática de una pestaña.
 * Devuelve null si no procede la inserción automática (desactivada, borrador…);
 * si procede pero ninguna firma coincide, devuelve un payload con signatureId null.
 */
async function autoPayload(tabId, { details, identityId } = {}) {
  const data = await loadAll();
  if (!data.settings.autoInsert) return null;
  details ??= await messenger.compose.getComposeDetails(tabId);
  if (skipForType(details.type, data.settings)) return null;
  const signature = await resolveSignature(details, data, identityId);
  return buildPayload(details, signature, data.settings);
}

/** Recalcula y envía la firma automática al editor (no toca las elegidas a mano). */
async function pushAuto(tabId, options) {
  try {
    const payload = await autoPayload(tabId, options);
    if (payload) await sendToCompose(tabId, { type: "sigmgr:auto", payload });
  } catch (e) {
    console.error("[Signature Manager] Error al actualizar la firma:", e);
  }
}

// ---------------------------------------------------------------------------
// Manejadores
// ---------------------------------------------------------------------------

/** El compose script avisa de que el editor está listo: devuelve la firma automática. */
async function handleComposeReady(tabId) {
  if (tabId == null) return null;
  const payload = await autoPayload(tabId);
  // Al abrir, si no hay firma que poner se deja la ventana como está.
  return payload?.signatureId ? payload : null;
}

/** Comprueba que el id recibido corresponde a una pestaña de redacción. */
async function assertComposeTab(tabId) {
  if (!Number.isInteger(tabId)) throw new Error("Invalid tab id");
  const tab = await messenger.tabs.get(tabId);
  if (tab?.type !== "messageCompose") throw new Error("Not a compose tab");
}

async function popupData(tabId) {
  await assertComposeTab(tabId);
  const { signatures } = await loadAll();
  let state = null;
  try {
    state = await messenger.tabs.sendMessage(tabId, { type: "sigmgr:getState" });
  } catch {
    // Script no cargado en esta pestaña: no hay firma nuestra.
  }
  return {
    signatures: signatures.map(({ id, name, format }) => ({ id, name, format })),
    currentId: state?.present ? state.signatureId : null,
  };
}

async function applyManual(tabId, signatureId) {
  await assertComposeTab(tabId);
  const { signatures, settings } = await loadAll();
  const details = await messenger.compose.getComposeDetails(tabId);
  const signature = signatures.find((s) => s.id === signatureId) || null;
  await sendToCompose(tabId, { type: "sigmgr:apply", manual: true, payload: buildPayload(details, signature, settings) });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Listeners (registrados en el nivel superior, necesario en MV3)
// ---------------------------------------------------------------------------

messenger.runtime.onInstalled.addListener(ensureComposeScript);
messenger.runtime.onStartup.addListener(ensureComposeScript);
// Cambio de remitente.
messenger.compose.onIdentityChanged.addListener((tab, identityId) => pushAuto(tab.id, { identityId }));

// Thunderbird no tiene evento de "destinatarios cambiados"; este se dispara, entre otros
// casos, al pasar de no tener destinatarios válidos a tenerlos.
messenger.compose.onComposeStateChanged.addListener((tab) => pushAuto(tab.id));

// Red de seguridad: justo antes de enviar se comprueba la firma con los destinatarios finales.
messenger.compose.onBeforeSend.addListener(async (tab, details) => {
  await pushAuto(tab.id, { details });
  return {};
});

messenger.runtime.onMessage.addListener((msg, sender) => {
  // Solo se aceptan mensajes de la propia extensión (no hay externally_connectable).
  if (sender?.id !== messenger.runtime.id) return false;
  switch (msg?.type) {
    case "sigmgr:composeReady":
      return handleComposeReady(sender.tab?.id);
    case "sigmgr:recheck":
      // Comprobación periódica o al recibir el foco el editor: recalcular.
      return sender.tab ? autoPayload(sender.tab.id) : Promise.resolve(null);
    case "sigmgr:popupData":
      return popupData(msg.tabId);
    case "sigmgr:applySignature":
      return applyManual(msg.tabId, msg.signatureId);
    default:
      return false;
  }
});

ensureComposeScript();
