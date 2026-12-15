# OpenCCA

Custom firmware for the Tigo CCA2 solar gateway, built on the vendor firmware
**4.0.8-ct**. It adds a local dashboard, a signed update portal, optional add-ons
and full root/SSH access, while blocking Tigo's automatic firmware updates.

**Installer page:** https://bobsilvio.github.io/OpenCCA/
**Releases:** https://github.com/Bobsilvio/OpenCCA/releases

## What OpenCCA adds

- **Local dashboard** at `http://<cca-ip>:8080` — live energy flow, per-panel
  data, history charts, diagnostics and settings. Works offline, installable as
  a phone app (PWA), in English, Italian, German, French and Spanish.
- **Signed update portal** (dashboard → *Update*) — downloads new OpenCCA
  releases from this repository. Every release is signed (ECDSA P-256) and its
  checksum is verified on the device before anything is installed.
- **Add-ons** (dashboard → *Add-ons*) — optional packages on a USB stick; today
  **Tailscale** for secure remote access.
- **Root & SSH** on port 22.
- **Capture mode** — Tigo's own firmware pushes are captured and never applied,
  so the gateway stays on OpenCCA.

## Install

1. Open the [installer page](https://bobsilvio.github.io/OpenCCA/) in **Chrome
   or Edge**, on a PC or Android phone (it uses Web Bluetooth).
2. Connect to the CCA over Bluetooth and choose **Install OpenCCA**.
3. Pick your options (SSH, telnet, a custom root/web password), then start.

The page runs `mod.sh` on the CCA: it downloads the latest signed OpenCCA release
for your device, verifies the signature and checksum, installs it with an
internal backup and **without reformatting** the flash, applies your options and
reboots. It never touches the Tigo cloud key. If a safe overlay install is not
possible it refuses rather than reformatting — in that case install from a PC
with `update/update_cca.py` (see the firmware repository).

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

Once installed, updates come from the dashboard: **Update → Check for updates**
lists the signed releases newer than the one installed, shows the release notes,
and installs the chosen one with an internal backup.

## Disclaimer

For authorized use on your own devices only.

---
*made by Bobsilvio*
