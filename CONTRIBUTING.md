# Contributing to OpenCCA

Thanks for helping improve OpenCCA. This public repository holds two things:

- the **installer page** (`index.html`, `mod.sh`) served at
  https://bobsilvio.github.io/OpenCCA/, and
- the **dashboard** source in [`dashboard/`](dashboard/) — the local web app
  that runs on the CCA at `http://<cca-ip>:8080`.

The firmware build, the signing key and the vendor material live elsewhere and
are maintained by the project owner. You do not need any of that to work on the
dashboard or the page.

## What you can contribute

- **Dashboard** (`dashboard/`): UI, charts, new views, bug fixes, and
  **translations** in `dashboard/lang.js`.
- **Installer page** (`index.html`): copy, translations, accessibility, layout.

## How changes reach a device

Open a pull request. Once it is merged, the project owner **builds and signs** a
new firmware image and publishes it as a signed GitHub release; devices then
offer it under **Update → Check for updates**. The signing key is private, so
releases can only be produced by the owner — this is what keeps the
auto-verified update path trustworthy.

## Testing your dashboard changes without a build

You can try changes on your own CCA without waiting for a release:

1. Package the changed files, laid out like the `dashboard/` folder
   (`index.html`, `app.js`, `cgi-bin/api.cgi`, …), into a `.tar.gz` (max 1 MB,
   no symlinks, no absolute paths, no `..`).
2. On the CCA dashboard go to **Update → Update OpenCCA** and upload it.

That path is **not** signature-checked, so only ever upload packages you built
yourself.

## Conventions

- **No build step.** Plain ES5-compatible JavaScript, no framework, no bundler —
  it has to run in the CCA's old BusyBox `httpd` + a basic browser.
- **i18n:** every user-facing string goes through `t(key)` with a `data-i18n`
  attribute and an entry in all five language blocks of `dashboard/lang.js`
  (EN/IT/DE/FR/ES). In `lang.js`, use the typographic apostrophe `’` (U+2019)
  inside single-quoted strings instead of the ASCII `'`.
- **CGI:** the scripts in `dashboard/cgi-bin/` run as root on the device. Keep
  them POSIX `sh` (BusyBox), keep output ASCII (`LC_ALL=C`), and keep the
  `Origin` / `Sec-Fetch-Site` cross-site checks intact.
- **Installer page revision:** bump `PAGE_REV` in `index.html` (format
  `YYYY.MM.DD.N`) in every change to the page. It is shown in the top bar and
  footer, and an open page compares it with the published copy to offer a reload.
- **No secrets.** Never commit credentials, keys or tokens. The only password
  that appears in the source is the documented public default `$olar`.

## License

By contributing you agree that your contribution is licensed under the
[MIT License](LICENSE).
