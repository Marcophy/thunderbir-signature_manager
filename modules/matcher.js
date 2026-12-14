/* Copyright (c) 2026 Marco A. Villena
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Resolución dirección de correo → firma.
//
// Tipos de patrón admitidos (sin distinguir mayúsculas):
//   usuario@ugr.es   dirección exacta                  (máxima prioridad)
//   @ugr.es          dominio exacto (también "ugr.es" o "*@ugr.es")
//   @*.ugr.es        el dominio y cualquier subdominio (go.ugr.es, correo.ugr.es…)
//   pepe*@*.es       comodín genérico
//   *                cualquier dirección                (mínima prioridad)
// Si varias reglas coinciden gana la más específica; a igualdad, la primera.

/** Extrae la dirección de un campo "Nombre <correo@dominio>". */
export function extractEmail(from) {
  if (typeof from !== "string" || !from) return null;
  const m = from.match(/<([^>]+)>/);
  const email = (m ? m[1] : from).trim().toLowerCase();
  return email.includes("@") ? email : null;
}

function escapeRe(s) {
  return s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

function globTest(glob, value) {
  const re = new RegExp("^" + glob.split("*").map(escapeRe).join(".*") + "$");
  return re.test(value);
}

/** Devuelve una puntuación > 0 si el patrón coincide (mayor = más específico). */
export function patternScore(email, rawPattern) {
  const p = String(rawPattern ?? "").trim().toLowerCase();
  if (!p || !email) return 0;
  if (p === "*" || p === "*@*") return 1;

  const domain = email.slice(email.lastIndexOf("@") + 1);

  let dom = null;
  if (p.startsWith("*@")) dom = p.slice(2);
  else if (p.startsWith("@")) dom = p.slice(1);
  else if (!p.includes("@")) dom = p;

  if (dom !== null) {
    if (dom.startsWith("*.") && !dom.slice(2).includes("*")) {
      const base = dom.slice(2);
      return domain === base || domain.endsWith("." + base) ? 100 + base.length : 0;
    }
    if (!dom.includes("*")) return domain === dom ? 1000 + dom.length : 0;
    return globTest(dom, domain) ? 10 + dom.replace(/\*/g, "").length : 0;
  }

  if (!p.includes("*")) return email === p ? 100000 : 0;
  return globTest(p, email) ? 10 + p.replace(/\*/g, "").length : 0;
}

/**
 * Busca la mejor coincidencia para una dirección o una lista de direcciones.
 * Con varias direcciones gana la coincidencia más específica; a igualdad, la de
 * la regla más alta y, después, la de la dirección que aparece antes.
 * @returns {{signature: object|null, rule: object|null, pattern: string|null, email: string|null, isDefault: boolean}}
 */
export function findMatch(emails, rules, signatures, defaultSignatureId) {
  const list = [].concat(emails ?? []).filter(Boolean);
  let best = { signature: null, rule: null, pattern: null, email: null, isDefault: false };
  let bestScore = 0;
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const signature = signatures.find((s) => s.id === rule.signatureId);
    if (!signature) continue;
    for (const email of list) {
      for (const pattern of rule.patterns || []) {
        const score = patternScore(email, pattern);
        if (score > bestScore) {
          bestScore = score;
          best = { signature, rule, pattern, email, isDefault: false };
        }
      }
    }
  }
  if (!best.signature && defaultSignatureId) {
    const signature = signatures.find((s) => s.id === defaultSignatureId) || null;
    if (signature) best = { signature, rule: null, pattern: null, email: null, isDefault: true };
  }
  return best;
}
