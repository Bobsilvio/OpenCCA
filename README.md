# OpenCCA

Custom firmware for the Tigo CCA2 solar gateway, built on the vendor firmware
**4.0.8-ct**. It gets you root, blocks Tigo's automatic firmware updates, and adds
a local dashboard, a signed update portal and optional add-ons — all on your own
device, offline.

**Installer page:** https://bobsilvio.github.io/OpenCCA/ · **Releases:** https://github.com/Bobsilvio/OpenCCA/releases

---

## The installer page: your choice

Open the [installer page](https://bobsilvio.github.io/OpenCCA/) in **Chrome or
Edge** (PC or Android), connect to the CCA over **Bluetooth**, and it first gets
you **root access**. Then it lets you choose what to do next:

### ✅ Install OpenCCA (recommended)
Custom firmware that protects your root access and adds management tools.

- Blocks Tigo OTA updates — **your root is never lost**
- Web dashboard: per-panel monitoring, trends and diagnostics
- Signed and verified OpenCCA updates
- Local recovery: backup, restore, access management
- SSH (and optionally Telnet) enabled on every boot

Official Tigo updates are still downloaded, but never installed — until *you*
choose to.

### ◻️ Don't install OpenCCA
Keep the original Tigo firmware, with the root you just obtained.

- No firmware change — everything stays original
- SSH active right away
- ✗ The next Tigo update **removes your root**
- ✗ No OTA block, no dashboard, no recovery
- ✗ Getting root back means repeating the whole procedure

You pick on the page; nothing is installed without your confirmation, and either
way the Tigo cloud key on your CCA is left untouched.

---

## Latest release — v4.0.8-ct-2

The newest signed image, from the [Releases](https://github.com/Bobsilvio/OpenCCA/releases) page:

- Keeps the Tigo firmware download off the public dashboard
- Reports **OTA capture mode** correctly (Tigo pushes are captured, not applied)
- Adds update-package tooling for building signed releases

Installs apply the image with an internal backup and **without reformatting** the
flash, then reboot. If a safe overlay install is not possible, the installer
refuses rather than reformatting.

---

## The dashboard

Reachable at `http://<cca-ip>:8080` once OpenCCA is installed. Works offline,
installable as a phone app (PWA), in English, Italian, German, French and Spanish.

**Overview** — live energy flow at a glance:

![OpenCCA dashboard — Overview](docs/screenshots/overview.png)

**Panels** — per-optimizer power, voltage and status:

![OpenCCA dashboard — Panels](docs/screenshots/panels.png)

**Trend** — production history and charts:

![OpenCCA dashboard — Trend](docs/screenshots/trend.png)

**Advanced** — diagnostics, access management and the signed update portal:

![OpenCCA dashboard — Advanced](docs/screenshots/advanced.png)

---

## Access after install

| Service | Port | Login |
|---------|------|-------|
| Dashboard | 8080 | optional web password |
| SSH | 22 | `root` |

The default root and web password is `$olar`. Set your own on the installer page
(leave the field empty to keep the default). The web password is also what the
[tigosolar-local](https://github.com/Bobsilvio) Home Assistant integration uses
to read data over port 80.

## Updating

From the dashboard: **Update → Check for updates** lists the signed releases
newer than the installed one, shows the release notes, and installs the chosen
one with an internal backup. New releases appear on the
[Releases](https://github.com/Bobsilvio/OpenCCA/releases) page.

## Disclaimer

For authorized use on your own devices only.

---
*made by Bobsilvio*
