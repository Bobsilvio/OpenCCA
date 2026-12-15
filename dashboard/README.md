# OpenCCA dashboard

Source of the OpenCCA local web app — the dashboard reachable at
`http://<cca-ip>:8080` once OpenCCA is installed. It is a static web app served
by the CCA's BusyBox `httpd`, with shell CGI scripts; there is **no build step**.

## Layout

| Path | What it is |
|---|---|
| `index.html`, `panels.html`, `trend.html`, `diagnostics.html`, `advanced.html`, `addons.html`, `update.html` | The dashboard tabs |
| `app.js` | All client logic (ES5, no framework) |
| `lang.js` | Translations (EN/IT/DE/FR/ES) via `t(key)` |
| `style.css` | Styles |
| `cgi-bin/*.cgi`, `cgi-bin/ecopush.sh` | Backend, POSIX `sh`, run as root on the device |
| `chart.min.js` | Vendored [Chart.js](https://www.chartjs.org/) (MIT) |
| `manifest.json`, `icon-*.png`, `icon.svg`, `logo.svg` | PWA assets |
| `httpd.conf`, `ecopush.conf` | Device config shipped with the app |

## Contributing

See [../CONTRIBUTING.md](../CONTRIBUTING.md). In short: open a PR; the owner
builds and signs a release that devices pick up under **Update → Check for
updates**. To try changes first, package them and upload via
**Update → Update OpenCCA** on your own CCA (that path is not signed — only
upload your own packages).

## Note

This folder is the published copy of the dashboard. It is bundled into the
signed firmware images released from this repository.
