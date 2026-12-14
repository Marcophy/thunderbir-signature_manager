# Signature Manager para Thunderbird (≥ 153)

Extensión MailExtension (Manifest V3) para gestionar varias firmas de correo.

- **Botón «Firma»** en la barra de la ventana de redacción para elegir firma o quitarla.
- **Inserción automática** según el destinatario o el remitente, con reglas que asocian una firma a
  uno o varios patrones (`usuario@ugr.es`, `@ugr.es`, `@*.ugr.es`, `*`) que se comparan con el
  **primer destinatario de Para** (y, si no coincide, con el remitente). Al cambiar los destinatarios o el remitente,
  la firma se sustituye (salvo que se haya elegido a mano con el botón).
- Firmas en **texto plano** o **HTML** (editor de código con vista previa; imágenes por URL o
  incrustadas en base64). Se convierten solas si la ventana de redacción está en otro formato.
- Interfaz en español e inglés. Copia de seguridad en JSON.

## Instalación para desarrollo

1. Thunderbird → *Herramientas → Complementos y temas* → ⚙ → *Depurar complementos*.
2. *Cargar complemento temporal…* y seleccionar `manifest.json`.
3. Abrir las opciones de la extensión, crear firmas y reglas.

## Empaquetar

Comprimir el **contenido** de esta carpeta (no la carpeta) en un `.zip` y renombrarlo a `.xpi`:

```powershell
# Desde la carpeta del proyecto (usa el tar de Windows para que las rutas lleven "/")
tar.exe -a -c -f dist/signature-manager.zip manifest.json background.js LICENSE _locales modules compose popup options icons
Rename-Item dist/signature-manager.zip signature-manager-1.0.0.xpi
```

No uses `Compress-Archive` de Windows PowerShell 5: guarda las rutas con `\` y
addons.thunderbird.net rechaza el paquete.

## Publicación

Los textos para la ficha de addons.thunderbird.net (resumen, descripción, privacidad y
notas para el revisor) están en `publicacion/ficha-ATN.md`. El identificador del
complemento (`browser_specific_settings.gecko.id` en `manifest.json`) **no debe cambiarse**
una vez publicado: es lo que permite que las actualizaciones lleguen a los usuarios.

## Estructura

| Archivo | Función |
|---|---|
| `background.js` | Registra el compose script, calcula la firma automática y atiende al popup |
| `compose/compose-script.js` | Inserta/reemplaza el bloque `div.tb-sigmgr` dentro del editor |
| `modules/matcher.js` | Dirección → firma (prioridad: exacta > dominio > subdominios > comodín) |
| `modules/convert.js` | Conversión HTML ↔ texto plano |
| `modules/storage.js` | Datos en `storage.local` (`signatures`, `rules`, `settings`) |
| `popup/` | Menú del botón de redacción |
| `options/` | Página de gestión de firmas, reglas, ajustes y copia de seguridad |

## Licencia

Copyright (c) 2026 Marco A. Villena.

Este proyecto se distribuye bajo la [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/).
El texto completo está en [`LICENSE`](LICENSE).
