/* Copyright (c) 2026 Marco A. Villena
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Conversión entre firmas HTML y texto plano.

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Texto plano → HTML (escapado, saltos de línea como <br>, enlaces clicables). */
export function textToHtml(text) {
  return escapeHtml(text)
    .replace(/\b(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
    .replace(/\r?\n/g, "<br>");
}

// ---------------------------------------------------------------------------
// Saneado de HTML
// ---------------------------------------------------------------------------
// Las firmas HTML pueden venir de una copia de seguridad de terceros, así que antes de
// insertarlas en el editor (y por tanto en el correo enviado) se eliminan elementos
// activos, manejadores de eventos y URLs peligrosas.

const FORBIDDEN_TAGS = new Set([
  "SCRIPT", "NOSCRIPT", "IFRAME", "FRAME", "FRAMESET", "OBJECT", "EMBED", "APPLET", "FORM",
  "INPUT", "BUTTON", "SELECT", "TEXTAREA", "OPTION", "LINK", "META", "BASE", "STYLE",
  "TEMPLATE", "SVG", "MATH", "PORTAL", "DIALOG",
]);
const URL_ATTRS = new Set(["href", "src", "background", "action", "formaction", "poster", "xlink:href", "cite", "longdesc"]);
const SAFE_LINK = /^(https?:|mailto:|tel:|#)/i;
const SAFE_IMG = /^(https?:|cid:|data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,)/i;

/** Devuelve una versión segura del HTML de una firma. */
export function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  for (const el of [...doc.body.querySelectorAll("*")]) {
    if (!el.isConnected) continue;
    if (FORBIDDEN_TAGS.has(el.tagName.toUpperCase())) {
      el.remove();
      continue;
    }
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value.replace(/[\u0000- \u007f- ]+/g, "");
      if (name.startsWith("on") || name === "srcdoc" || name === "srcset" || name === "formaction") {
        el.removeAttribute(attr.name);
      } else if (URL_ATTRS.has(name)) {
        const ok = el.tagName === "IMG" && name === "src" ? SAFE_IMG.test(value) : SAFE_LINK.test(value);
        if (!ok) el.removeAttribute(attr.name);
      } else if (name === "style" && /javascript:|expression\s*\(|-moz-binding|behavior\s*:/i.test(value)) {
        el.removeAttribute(attr.name);
      }
    }
    if (el.tagName === "A" && el.getAttribute("target")) el.setAttribute("rel", "noopener noreferrer");
  }
  return doc.body.innerHTML;
}

// ---------------------------------------------------------------------------

const BLOCK = new Set([
  "ADDRESS", "ARTICLE", "BLOCKQUOTE", "DIV", "DL", "DT", "DD", "FOOTER", "H1", "H2", "H3",
  "H4", "H5", "H6", "HEADER", "HR", "LI", "OL", "P", "PRE", "SECTION", "TABLE", "TR", "UL",
]);

/** HTML → texto plano legible. */
export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  const out = [];

  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        out.push(child.textContent.replace(/\s+/g, " "));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "HEAD") continue;
      if (tag === "BR") { out.push("\n"); continue; }
      if (tag === "IMG") { const alt = child.getAttribute("alt"); if (alt) out.push(alt); continue; }
      if (tag === "HR") { out.push("\n----------\n"); continue; }

      const block = BLOCK.has(tag);
      if (block) out.push("\n");
      if (tag === "LI") out.push("• ");
      if ((tag === "TD" || tag === "TH") && child.previousElementSibling) out.push("  ");
      walk(child);
      if (tag === "A") {
        const href = (child.getAttribute("href") || "").trim();
        const text = child.textContent.trim();
        const target = href.replace(/^mailto:/i, "");
        if (/^(https?:|mailto:)/i.test(href) && target && target !== text) out.push(` <${target}>`);
      }
      if (block) out.push("\n");
    }
  };
  walk(doc.body);

  return out
    .join("")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
