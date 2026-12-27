<div align="center">
  <img src="docs/banner.svg" alt="OpenCCA" width="440">
</div>

<div align="center">
  <img src="docs/based-on.svg?v=2" alt="Original Tigo firmware 4.0.0–4.0.8 — nothing removed, features added" width="560">
</div>

<p align="center">
  <b>The original Tigo CCA firmware, with extra features added.</b><br>
  Same vendor firmware (<b>any Tigo 4.0.0 – 4.0.8</b>) — nothing removed — plus a local dashboard,
  update control and recovery tools.<br>
  Runs on the <b>CCA2</b> and on the older <b>TigoBCC</b>.<br>
  Your panel data on your own network, without depending on the Tigo cloud.
</p>

<p align="center">
  <b>Installer page:</b> https://bobsilvio.github.io/OpenCCA/ ·
  <b>Releases:</b> https://github.com/Bobsilvio/OpenCCA/releases
</p>

---

> [!WARNING]
> This is an **unofficial** project. It is not affiliated with, endorsed or supported by Tigo Energy.
> Installing custom firmware may void your warranty and, if done wrong, can leave the CCA unusable.
> Read this page before you start, and keep the backups the tools make.

## Supported devices

| Device | Hardware name | Tigo firmware | OpenCCA Test | Full install |
|---|---|---|---|---|
| **CCA2** (NXP i.MX6) | `CCA2_iMX6` | `4.0.0-ct` – `4.0.8-ct` | ✅ | ✅ |
| **TigoBCC** (Atmel AT91SAM9G20) | `GESBC_9G20` | `4.0.8-nd` | ✅ | ✅ |

The installer recognizes the model and the firmware by itself, and stops if they are not supported.

**On the TigoBCC**, the full install, the system backup, updates from the dashboard, LAN access to the
Tigo pages and MQTT with Home Assistant are confirmed on a real device. Good to know:

- use release **4.0.8-ct-43 or later**: earlier ones have problems on this model that are now fixed;
- the processor is slower: after a restart the 7-day chart can take a few minutes to appear, and MQTT
  updates arrive about once a minute;
- the temperature of the CCA itself is shown from release **4.0.8-ct-44**;
- the Tailscale add-on and a restore from the system backup have not been tried on this model yet;
- there is no uninstall procedure for this model yet.

If something does not work, please open an [issue](https://github.com/Bobsilvio/OpenCCA/issues).

## What OpenCCA does

OpenCCA runs on top of the vendor firmware already on the device — any Tigo base from **4.0.0-ct to
4.0.8-ct**, or **4.0.8-nd** on the TigoBCC — and adds:

| Feature | Where | What it gives you |
|---|---|---|
| **Local dashboard** | `http://<cca-ip>:8080` | Live energy flow, per-panel data, history charts, diagnostics and settings. Works offline, installable as an app on phones (PWA), in English, Italian, German, French and Spanish. |
| **Update portal** | Dashboard → *Update* | Downloads new OpenCCA releases from this repository. Every release is signed and checked on the device before anything is installed. |
| **Vendor OTA control** | Dashboard → *Options* | Tigo's automatic updates are **blocked by default**. A toggle lets you allow them again — which reinstalls the stock Tigo firmware and removes OpenCCA — so your root is never lost silently. |
| **Services** | Dashboard → *Options* | SSH, Telnet and a built-in FTP server, each with start/stop and start-at-boot, grouped in one place. |
| **Add-ons** | Dashboard → *Add-ons* | Optional packages on a USB stick. Today: **Tailscale** for secure remote access, with a one-click login. |
| **Home Assistant (MQTT)** | Dashboard → *Options* | Pushes live data to an MQTT broker (Mosquitto) with Home Assistant auto-discovery; aggregate or per-panel. |
| **Panel password** | Dashboard → *Options* | Optional username and password for the whole dashboard. |
| **Recovery service** | `http://<cca-ip>:8088` | Independent rescue page: reset credentials, diagnostics, guarded firmware install. Keeps working even if the dashboard breaks. |
| **SSH access** | port 22 | Root shell enabled at boot. |
| **LAN access to the stock pages** | port 80 | The original Tigo web pages also work from your home network, not only from Tigo's VPN. |

## The installer page: your choice

Open the [installer page](https://bobsilvio.github.io/OpenCCA/) in **Chrome or Edge** (PC or
Android), connect to the CCA over **Bluetooth**, and it first gets you **root access**. Then it lets
you choose what to do next:

### ✅ Install OpenCCA (recommended)
Custom firmware that protects your root access and adds management tools.

- Blocks Tigo OTA updates — **your root is never lost**
- Web dashboard: per-panel monitoring, trends and diagnostics
- Signed and verified OpenCCA updates
- Local recovery: backup, restore, access management
- SSH (and optionally Telnet) enabled on every boot

### 🧪 OpenCCA Test
Try the dashboard first. It runs in the RAM of the CCA and installs nothing.

- OpenCCA writes nothing to the CCA: the Tigo firmware and its backup stay as they are
- Panels, trends and diagnostics, read-only
- Gone at the next reboot, by itself after 24 hours, or with *End test*
- The advised choice on a firmware OpenCCA has never been tried on: *Diagnostics* → *Create file*
  makes a text file you can read and attach to an issue
- During the test anyone on your local network can see the dashboard

### ◻️ Don't install OpenCCA
Keep the original Tigo firmware, with the root you just obtained.

- No firmware change — everything stays original
- SSH active right away
- ✗ The next Tigo update **removes your root**
- ✗ No OTA block, no dashboard, no recovery
- ✗ Getting root back means repeating the whole procedure

You pick on the page; nothing is installed without your confirmation, and either way the Tigo cloud
key on your CCA is left untouched.

## How the CCA works

A few basics that avoid most mistakes.

- **Hardware:** NXP i.MX6 (model `CCA2_iMX6`) or, on the older TigoBCC, Atmel AT91SAM9G20 (model
  `GESBC_9G20`). Both are ARM with Linux and BusyBox.
- **Firmware image:** a `.img` is the full contents of the application layer (`/mnt/ffs`). It never
  touches the bootloader, kernel or base system.
- **Nightly integrity check:** every night the CCA compares the installed files with a stored
  checksum list and, if one differs, restores its last good image and reboots. OpenCCA keeps the
  dashboard and its settings **out** of that list on purpose, so using the dashboard never triggers
  a reset. After an OpenCCA install, the stored image is OpenCCA's own, so a reset restores OpenCCA,
  not the vendor firmware.

OpenCCA installs as a small **overlay** on top of the Tigo firmware already on the device — any base
from **`4.0.0-ct` to `4.0.8-ct`**, or **`4.0.8-nd`** on the TigoBCC — without replacing it. Overlay
releases are numbered **`4.0.8-ct-N`** (`-ct-1`, `-ct-2`, …); that number is the OpenCCA build, not the
base it runs on, and the same release is used on both models.
Support for a newer Tigo base is added after it is tested.

## The dashboard

Reachable at `http://<cca-ip>:8080` once OpenCCA is installed. Works offline, installable as a phone
app (PWA), in English, Italian, German, French and Spanish.

The dashboard is open source: its code lives in [`dashboard/`](dashboard/), and contributions —
features, fixes, translations — are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

| Tab | Content |
|---|---|
| **Overview** | Live power, energy flow (PV, grid, battery, home), today and total energy, best panel, string summary. |
| **Panels** | Every optimizer with power, voltages, current, temperature and radio signal; search, ranking, underperforming panels. |
| **Trend** | History charts per panel and per system, with drag-to-zoom and day selection. |
| **Diagnostics** | Firmware, kernel, uptime, temperature, memory, flash, network and services. |
| **Options** | Services (SSH, Telnet, FTP), the MQTT publisher, vendor OTA control, local data access, cloud and Modbus timing, panel/root/web passwords, recovery link, reboot. |
| **Add-ons** | Optional packages on a USB stick: Tailscale, with download, start/stop, start-at-boot and one-click login. |
| **Update** | OpenCCA updates from this repository. |

**Overview** — live energy flow at a glance:

![OpenCCA dashboard — Overview](docs/screenshots/overview.png)

**Panels** — per-optimizer power, voltage and status:

![OpenCCA dashboard — Panels](docs/screenshots/panels.png)

**Trend** — production history and charts:

![OpenCCA dashboard — Trend](docs/screenshots/trend.png)

**Options** — services, OTA control, access management and more:

![OpenCCA dashboard — Options](docs/screenshots/advanced.png)

## Add-ons and integrations

OpenCCA ships a few optional extras, all **off by default**.

### Tailscale — secure remote access

A [Tailscale](https://tailscale.com) VPN mesh lets you reach the dashboard and SSH from anywhere,
without opening any port to the internet. On **Add-ons** (a USB stick is required — the binary is
downloaded onto it): one click installs it, then **Connect** gives you a login link; authorize the
CCA in your Tailscale account and it joins your tailnet. Start/stop and start-at-boot are on the same
card. Once connected, reach the dashboard at `http://<tailscale-ip>:8080`.

### MQTT — live data to Home Assistant

The **MQTT** publisher pushes the plant's live data to an MQTT broker (for example Mosquitto on Home
Assistant) using **Home Assistant MQTT Discovery**: the entities appear in Home Assistant on their
own, with no custom integration to install. Configure it on **Options → MQTT** — broker host and
port, username and password, topic prefix and publish interval — then pick what to publish:

- **Aggregate** — five entities: PV power, energy today, panel count, best-panel power, CPU temperature
  (on the TigoBCC, from release 4.0.8-ct-44).
- **Aggregate + per-panel** — the above plus power, voltage and temperature for every optimizer.

If inverter Modbus data is present, Home Assistant also gets inverter, grid, load, frequency and
battery sensors for the columns that exist. If the CCA has no panel DAQ files, PV power and today's
PV energy come from that inverter file. Plants with optimizers keep the panel totals.

It uses plain MQTT (port 1883), so the broker password travels unencrypted: use it only on a trusted
LAN. It ships disabled; enable it after setting a broker.

> MQTT is an alternative to the [tigosolar-local](https://github.com/Bobsilvio) Home Assistant
> integration, which pulls the same data over HTTP. Use one or the other — running both creates
> duplicate entities in Home Assistant.

## Access after install

| Service | Port | Login |
|---------|------|-------|
| Dashboard | 8080 | optional web password |
| SSH | 22 | `root` |

The default root and web password is `$olar`. Set your own on the installer page (leave the field
empty to keep the default), or later in **Options**. The web password is also what the
[tigosolar-local](https://github.com/Bobsilvio) Home Assistant integration uses to read data over
port 80. Every dashboard page shows a red warning until you change both defaults.

## Updating

From the dashboard: **Update → Check for updates** shows the newest signed release, if it is newer than
the installed one, with its release notes. Every release is complete, so you can go straight to the
newest one. The releases in between are listed by name under **Previous versions**: their details and
signature are read only when you download one.

An update adds the new OpenCCA files on top of the installed firmware, **without reformatting** the
flash and without a reboot: when it is done, press **Done** to reload the page. If the package does not
fit your CCA, the update is refused. All releases are on the
[Releases](https://github.com/Bobsilvio/OpenCCA/releases) page.

How a release is checked on the CCA:

1. The CCA downloads a signed manifest from the release.
2. It verifies the signature (ECDSA P-256) with the public key built into the firmware. **Unsigned
   or altered manifests are refused.**
3. It checks the version, file name, size and SHA-256 of the payload against the signed manifest.

The signature matters because the CCA's downloader does not verify HTTPS certificates: without it,
anyone between the CCA and the internet could serve a fake firmware.

### Vendor Tigo firmware

Tigo's own updates are **not installed automatically**. In **Options** a toggle keeps them blocked
(the default) or allows them again — and allowing them lets the next original Tigo firmware install
itself, which removes OpenCCA. Keep it blocked to stay on OpenCCA.

## Security

Read this before exposing anything.

- **Default credentials.** The first install sets the root and web passwords to `$olar`, a public
  password. Change both, in **Options** or on the recovery page. The new hashes are computed on the
  CCA and never leave it.
- **No Tigo keys in OpenCCA images.** Tigo's cloud client key is the same on every CCA. OpenCCA
  images do not contain it: the installer keeps the copy already on your CCA.
- **Updates keep your passwords.** When OpenCCA is already installed, an update keeps the passwords
  you set. *Restore all access* brings back the default.
- **Plain HTTP.** Ports 80, 8080 and 8088 use HTTP, so passwords travel unencrypted. Use them only at
  home or through Tailscale. **Never forward these ports to the internet.**
- **Cross-site requests.** Every dashboard action refuses requests coming from other websites, so a
  malicious page cannot use your saved password.
- **Port 8088 (recovery)** has no authentication by design — it is the rescue path. Anyone on your
  network can use it. The built-in **FTP** add-on also has no password and is cleartext: it ships
  off and should be used only on a trusted LAN. The **MQTT** publisher likewise sends over plain
  port 1883 — keep it on a trusted LAN too.
- **Signed updates.** Only releases signed with the project key are accepted by the update portal.

## Recovery and troubleshooting

| Problem | What to do |
|---|---|
| Dashboard (8080) not responding | Restart it over SSH, or use the recovery page on port 8088. |
| Settings or dashboard files vanished overnight | The nightly check found a modified protected file and restored the backup image. Reinstall from a release instead of editing files on the device. |
| Locked out of SSH | Recovery page on 8088 → reset SSH and passwords. |
| Forgot the panel password | Clear it over SSH, or from the recovery page. |

## Known limitations

- Runs on a **CCA2** (i.MX6) with base firmware **4.0.0 – 4.0.8** (verified on 4.0.0, 4.0.1 and 4.0.8; the bases in between are bracketed by those).
- Runs on the older **TigoBCC** with firmware **4.0.8-nd** only; see
  [Supported devices](#supported-devices) for what differs on this model.
- Ports 80, 8080 and 8088 are plain HTTP; the manual dashboard upload and the recovery page have no
  signature check (use them on a trusted network only).
- Add-on downloads are not signed yet.
- The dashboard needs a recent browser.

## Liability

OpenCCA is free software provided **"as is", without any warranty**. You install and run it **at your
own risk**. Modifying firmware can interrupt monitoring, void the manufacturer's warranty, or in the
worst case leave the device unusable. OpenCCA installs with an internal backup and refuses unsafe
operations, but the author accepts **no liability** for any damage, data loss or malfunction arising
from its use. You are responsible for your own device and for complying with the rules that apply to
you.

## Legal basis

OpenCCA is an **independent project** meant for the **owner** of a Tigo CCA, to make it interoperate
with their **own** software — reading the gateway's data into Home Assistant through the
[tigosolar-local](https://github.com/Bobsilvio) integration — not to infringe anyone's rights. It is
not affiliated with, authorized or endorsed by Tigo Energy.

**What OpenCCA distributes.** Only original OpenCCA code (dashboard, recovery tools, modification
scripts), applied as a small **overlay to the owner's own copy** of the Tigo firmware already on the
device. OpenCCA does **not** redistribute Tigo's proprietary firmware, binaries or any full firmware
image; vendor files, where touched, are patched on the device, not shipped.

The project is informed, subject to their conditions and limits, by:

- **Interoperability** — Directive 2009/24/EC, Art. 6; Italy, Art. 64-quater of Law 633/1941.
- **Observation, study and testing** — Directive 2009/24/EC, Art. 5(3); Italy, Art. 64-ter.
- **Functionality and data formats** — CJEU, *SAS Institute*, C-406/10.
- **Error correction** — CJEU, *Top System*, C-13/20.
- **Access to your device's data** — EU Data Act, Regulation (EU) 2023/2854, Art. 4–5, applicable
  since 12 September 2025.

These do **not** authorize circumventing technical protection measures or redistributing proprietary
firmware. All rights in Tigo's software, firmware and trademarks remain with their owners; the
OpenCCA **MIT license covers only original OpenCCA code**.

Full text in **[LEGAL.md](LEGAL.md)**. This is background information, **not legal advice**; rules
differ by country and change over time.

---
*made by Bobsilvio*
