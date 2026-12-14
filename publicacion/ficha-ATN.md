# Ficha para addons.thunderbird.net — Signature Manager 1.0.0

Paquete: `dist/signature-manager-1.0.0.xpi`
Envío: https://addons.thunderbird.net/developers/addon/submit/ → «On this site» (listado público).

## Datos generales

| Campo | Valor |
|---|---|
| Nombre | Signature Manager |
| Categorías | Message and News Reading / Miscellaneous (Composición) |
| Etiquetas | signature, firma, compose, html signature, identity |
| Licencia | Mozilla Public License, version 2.0 (archivo `LICENSE` incluido en el paquete) |
| ¿Código minificado o generado? | No. Todo el código es JS plano sin compilar; no hace falta enviar código fuente aparte. |
| Política de privacidad | Ver más abajo |

## Resumen (English, máx. 250 caracteres)

Manage multiple plain-text or HTML signatures, pick one from a button in the compose window, and let rules insert the right signature automatically based on the first recipient or the sender address.

## Resumen (Español)

Gestiona varias firmas en texto plano o HTML, elígelas desde un botón en la ventana de redacción y deja que las reglas inserten automáticamente la firma adecuada según el primer destinatario o el remitente.

## Descripción (English)

Signature Manager lets you keep as many email signatures as you need and always send the right one.

**Features**

- **Signature button in the compose window** — choose any of your signatures, or remove it, with one click. The signature is replaced, never duplicated.
- **Automatic signatures by address** — create rules that link a signature to one or more address patterns:
  - `name@example.org` — exact address
  - `@example.org` — whole domain
  - `@*.example.org` — domain and all subdomains
  - `*` — any address
  Rules are checked against the **first "To" recipient** and/or the **sender**, and the signature updates live as you change recipients or the From address.
- **Plain text or HTML** — HTML signatures are edited as code with a live preview. Add images by URL or upload them to embed them in the signature. Signatures are converted automatically when composing in the other format.
- **Default signature**, choice of position (above the quote or at the bottom), optional "-- " separator, and behaviour for replies and forwards.
- **Backup** — export and import all signatures, rules and settings as JSON.
- Interface in English and Spanish.

Tip: you can leave each identity's built-in signature empty in Account Settings, or let the add-on remove it automatically to avoid duplicates.

## Descripción (Español)

Signature Manager te permite tener tantas firmas de correo como necesites y enviar siempre la adecuada.

**Funciones**

- **Botón de firma en la ventana de redacción** — elige cualquiera de tus firmas, o quítala, con un clic. La firma se sustituye, nunca se duplica.
- **Firmas automáticas por dirección** — crea reglas que asocian una firma a uno o varios patrones:
  - `nombre@ejemplo.org` — dirección exacta
  - `@ejemplo.org` — todo el dominio
  - `@*.ejemplo.org` — el dominio y sus subdominios
  - `*` — cualquier dirección
  Las reglas se comparan con el **primer destinatario de «Para»** y/o con el **remitente**, y la firma se actualiza al momento cuando cambias los destinatarios o el remitente.
- **Texto plano o HTML** — las firmas HTML se editan como código con vista previa en vivo. Añade imágenes por URL o súbelas para incrustarlas. Las firmas se convierten solas si redactas en el otro formato.
- **Firma por defecto**, posición (encima de la cita o al final), separador «-- » opcional y comportamiento en respuestas y reenvíos.
- **Copia de seguridad** — exporta e importa firmas, reglas y ajustes en JSON.
- Interfaz en español e inglés.

## Política de privacidad (English)

Signature Manager does not collect, transmit or share any data. Signatures, rules and settings are stored only in Thunderbird's local extension storage on your computer. The add-on reads the sender identity and the first recipient of the message being composed solely to choose a signature locally; this information never leaves your computer. The add-on makes no network requests of its own. Images referenced by URL inside a signature are loaded by the recipient's mail client like any other remote image in an email.

## Notas para el revisor (English)

- No build step, no minified or third-party code. All files are hand-written plain JavaScript.
- Permissions:
  - `compose` — read compose details (sender, first "To" recipient, plain/HTML mode) and react to identity/state changes and `onBeforeSend`.
  - `scripting` — register a compose script (`compose/compose-script.js`) that inserts/replaces the signature block (`div.tb-sigmgr`) in the editor.
  - `storage` — store signatures, rules and settings locally.
  - `accountsRead` — list the user's identities to suggest address patterns and resolve the sender address.
- Thunderbird has no "recipients changed" event, so the compose script asks the background once per second for the signature that should apply; the editor DOM is only modified when the result changes.
- Signature HTML is sanitized (`modules/convert.js → sanitizeHtml`) before being inserted into the editor: scripts, frames, forms, SVG/MathML, event handlers and non-http(s)/mailto/tel URLs are removed.
- The options page preview uses a sandboxed iframe (`sandbox=""`).
- Testing: create a signature in the options page, add a rule with pattern `@example.org`, open a new message and type `someone@example.org` as the first recipient — the signature is inserted within one second.
