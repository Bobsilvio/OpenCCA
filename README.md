# OpenCCA

Custom firmware tools for Tigo CCA2 solar gateway.

## Supported firmware

- CCA2 firmware **up to 4.0.8**

## What it does

- Blocks automatic firmware updates
- Sets root password for SSH/Telnet access
- Enables telnetd on boot (port 2323)
- Persistent across reboots

## Usage

Install the **OpenCCA Installer** app on your Android device, connect to the CCA via BLE, then press **INSTALL MOD**. The CCA downloads and executes `mod.sh` automatically.

## Access after install

| Service | Port | Credentials |
|---------|------|-------------|
| SSH     | 22   | root / $olar |
| Telnet  | 2323 | root shell   |

## Disclaimer

For authorized security research on your own devices only.

---
*made by Bobsilvio*
