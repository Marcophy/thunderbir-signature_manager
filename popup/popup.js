/* Copyright (c) 2026 Marco A. Villena
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { localize, t } from "../modules/i18n.js";

localize();

const list = document.getElementById("list");
const message = document.getElementById("message");

document.getElementById("manage").addEventListener("click", async () => {
  await messenger.runtime.openOptionsPage();
  window.close();
});

function showMessage(text) {
  message.textContent = text;
  message.hidden = false;
}

function item({ label, badge, checked, extraClass, onClick }) {
  const li = document.createElement("li");
  const btn = document.createElement("button");
  btn.className = "item" + (extraClass ? " " + extraClass : "");
  btn.setAttribute("role", "menuitemradio");
  btn.setAttribute("aria-checked", String(checked));

  const check = document.createElement("span");
  check.className = "check";
  check.textContent = checked ? "✓" : "";
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = label;
  btn.append(check, name);
  if (badge) {
    const b = document.createElement("span");
    b.className = "badge";
    b.textContent = badge;
    btn.append(b);
  }
  btn.addEventListener("click", onClick);
  li.append(btn);
  return li;
}

async function main() {
  const [tab] = await messenger.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.type !== "messageCompose") {
    showMessage(t("popupNotCompose"));
    return;
  }

  const { signatures, currentId } = await messenger.runtime.sendMessage({ type: "sigmgr:popupData", tabId: tab.id });

  const apply = (signatureId) => async () => {
    try {
      await messenger.runtime.sendMessage({ type: "sigmgr:applySignature", tabId: tab.id, signatureId });
      window.close();
    } catch (e) {
      showMessage(t("popupError") + " " + (e?.message || e));
    }
  };

  if (!signatures.length) showMessage(t("popupEmpty"));

  for (const s of signatures) {
    list.append(
      item({
        label: s.name || t("sigUnnamed"),
        badge: s.format === "html" ? "HTML" : "TXT",
        checked: s.id === currentId,
        onClick: apply(s.id),
      })
    );
  }
  list.append(item({ label: t("popupNoSignature"), checked: !currentId, extraClass: "none", onClick: apply(null) }));
  list.querySelector("button")?.focus();
}

main().catch((e) => showMessage(t("popupError") + " " + (e?.message || e)));
