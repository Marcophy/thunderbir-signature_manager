/* Copyright (c) 2026 Marco A. Villena
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Se ejecuta dentro del editor de cada ventana de redacción.
// Inserta, reemplaza o elimina el bloque de firma gestionado por la extensión.

(() => {
  if (window.__tbSigMgrLoaded) return;
  window.__tbSigMgrLoaded = true;

  const CLASS = "tb-sigmgr";
  const QUOTE_SELECTORS = [
    ".moz-cite-prefix",
    ".moz-forward-container",
    "blockquote[type='cite']",
    "span[_moz_quote]",
  ];

  // manual = el usuario eligió una firma desde el botón; no se sustituye al cambiar de remitente.
  const state = { signatureId: null, manual: false };

  const own = () => document.querySelector("." + CLASS);

  function removeOwn() {
    document.querySelectorAll("." + CLASS).forEach((n) => n.remove());
  }

  /** Quita la firma nativa de Thunderbird, pero nunca la del mensaje citado o reenviado. */
  function removeNative() {
    document.querySelectorAll(".moz-signature:not(." + CLASS + ")").forEach((n) => {
      if (!n.closest("blockquote, .moz-forward-container, .moz-cite-prefix")) n.remove();
    });
  }

  /** Primer elemento de cita/reenvío, subido hasta ser hijo directo de <body>. */
  function quoteAnchor() {
    const body = document.body;
    let first = null;
    for (const sel of QUOTE_SELECTORS) {
      const el = body.querySelector(sel);
      if (el && (!first || el.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING)) first = el;
    }
    if (!first) return null;
    while (first.parentNode && first.parentNode !== body) first = first.parentNode;
    return first;
  }

  function build(p) {
    const div = document.createElement("div");
    div.className = "moz-signature " + CLASS;
    div.dataset.sigId = p.signatureId;
    div.appendChild(document.createElement("br")); // línea en blanco antes de la firma
    if (p.isPlainText) {
      const lines = (p.separator ? ["-- "] : []).concat(String(p.text ?? "").split(/\r?\n/));
      lines.forEach((line, i) => {
        div.appendChild(document.createTextNode(line));
        if (i < lines.length - 1) div.appendChild(document.createElement("br"));
      });
    } else {
      // El HTML llega ya saneado desde background.js (sanitizeHtml). DOMParser crea un
      // documento inerte (sin scripts ni carga de recursos) del que se importan los nodos.
      if (p.separator) div.append(document.createTextNode("-- "), document.createElement("br"));
      const parsed = new DOMParser().parseFromString(String(p.html ?? ""), "text/html");
      for (const node of [...parsed.body.childNodes]) div.appendChild(document.importNode(node, true));
    }
    return div;
  }

  function apply(payload, manual) {
    removeOwn();
    state.manual = manual;
    if (!payload || !payload.signatureId) {
      state.signatureId = null;
      return;
    }
    if (payload.removeNative) removeNative();
    const block = build(payload);
    const anchor = payload.position === "aboveQuote" ? quoteAnchor() : null;
    if (anchor) document.body.insertBefore(block, anchor);
    else document.body.appendChild(block);
    state.signatureId = payload.signatureId;
  }

  /** Aplica una firma automática solo si no hay una manual y si realmente cambia. */
  function applyAuto(payload) {
    if (!payload || state.manual) return;
    const wanted = payload.signatureId || null;
    const current = own() ? state.signatureId : null;
    if (wanted === current) return;
    apply(payload, false);
  }

  browser.runtime.onMessage.addListener((msg) => {
    switch (msg?.type) {
      case "sigmgr:apply":
        apply(msg.payload, !!msg.manual);
        return Promise.resolve({ ...state });
      case "sigmgr:auto":
        applyAuto(msg.payload);
        return Promise.resolve({ ...state });
      case "sigmgr:getState":
        return Promise.resolve({ ...state, present: !!own() });
      default:
        return undefined;
    }
  });

  // Recalcular la firma automática cuando cambian los destinatarios. Thunderbird no
  // emite un evento para ello, así que se comprueba cada segundo (y al volver al
  // cuerpo del mensaje). applyAuto solo modifica el editor si la firma cambia.
  const RECHECK_INTERVAL_MS = 1000;
  let recheckTimer;
  let inFlight = false;
  const recheckNow = () => {
    if (state.manual || inFlight) return;
    inFlight = true;
    browser.runtime
      .sendMessage({ type: "sigmgr:recheck" })
      .then(applyAuto)
      .catch((e) => console.error("[Signature Manager]", e))
      .finally(() => (inFlight = false));
  };
  const recheckSoon = () => {
    clearTimeout(recheckTimer);
    recheckTimer = setTimeout(recheckNow, 150);
  };
  window.addEventListener("focus", recheckSoon);
  document.addEventListener("focusin", recheckSoon);
  setInterval(recheckNow, RECHECK_INTERVAL_MS);

  // Al abrir el editor: si ya hay una firma nuestra (borrador reabierto) se respeta;
  // si no, se pide al fondo la firma automática.
  const existing = own();
  if (existing) {
    state.signatureId = existing.dataset.sigId || null;
    return;
  }
  browser.runtime
    .sendMessage({ type: "sigmgr:composeReady" })
    .then((payload) => {
      if (payload && !state.manual && !own()) apply(payload, false);
    })
    .catch((e) => console.error("[Signature Manager]", e));
})();
