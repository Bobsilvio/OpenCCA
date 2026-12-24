#!/bin/sh
# OpenCCA update portal: thin bridge to cca_update.sh (signed GitHub releases)
# and cca_recovery_install.sh (guarded image installation).
PATH=/usr/bin:/bin:/usr/sbin:/sbin:/mnt/ffs/bin:/mnt/ffs/mgmtu/bin
UPDATER=/mnt/ffs/sbin/cca_update.sh
INSTALLER=/mnt/ffs/sbin/cca_recovery_install.sh

json() { printf 'Status: %s\r\nContent-Type: application/json\r\nCache-Control: no-store\r\n\r\n{"ok":%s,"message":"%s"}\n' "$1" "$2" "$3"; exit 0; }
param() { printf '%s' "$2" | tr '&' '\n' | sed -n "s/^$1=//p" | head -n 1 | tr -cd 'A-Za-z0-9._-'; }

[ -x "$UPDATER" ] && [ -x "$INSTALLER" ] || json '501 Not Implemented' false 'Firmware senza portale aggiornamenti: installare una build 4.0.8-ct-1 o successiva.'

case "$REQUEST_METHOD" in
 GET)
  case "$(param view "${QUERY_STRING:-}")" in
   status)  exec "$UPDATER" status ;;
   check)   exec "$UPDATER" check ;;
   notice)  exec "$UPDATER" notice ;;
   install) exec "$INSTALLER" status ;;
   backup)  exec "$INSTALLER" backup-download "$(param token "${QUERY_STRING:-}")" ;;
   *) json '400 Bad Request' false 'Vista non valida.' ;;
  esac ;;
 POST)
  # Same-origin guard (CSRF). Old BusyBox httpd (<=1.21) drops Origin and
  # Sec-Fetch-Site but forwards Host and Referer; newer versions forward all.
  # Trust the first signal present; refuse when none can be verified.
  if [ -n "${HTTP_ORIGIN:-}" ]; then
    case "$HTTP_ORIGIN" in "http://$HTTP_HOST"|"https://$HTTP_HOST") ;; *) json '403 Forbidden' false 'Cross-site request refused.' ;; esac
  elif [ -n "${HTTP_SEC_FETCH_SITE:-}" ]; then
    case "$HTTP_SEC_FETCH_SITE" in same-origin|none) ;; *) json '403 Forbidden' false 'Cross-site request refused.' ;; esac
  else
    case "${HTTP_REFERER:-}" in "http://$HTTP_HOST"|"https://$HTTP_HOST"|"http://$HTTP_HOST/"*|"https://$HTTP_HOST/"*) ;; *) json '403 Forbidden' false 'Cross-site request refused.' ;; esac
  fi
  case "$CONTENT_LENGTH" in ''|*[!0-9]*) json '400 Bad Request' false 'Richiesta non valida.' ;; esac
  [ "$CONTENT_LENGTH" -gt 0 ] && [ "$CONTENT_LENGTH" -le 512 ] || json '413 Payload Too Large' false 'Richiesta troppo grande.'
  body=$(dd bs=1 count="$CONTENT_LENGTH" 2>/dev/null)
  case "$(param action "$body")" in
   fetch)   exec "$UPDATER" fetch "$(param tag "$body")" ;;
   ignore)  exec "$UPDATER" ignore "$(param tag "$body")" ;;
   backup)  exec "$INSTALLER" backup ;;
   install) c=$(param confirm "$body")
            case "$c" in SAVED|SKIP) ;; *) json '400 Bad Request' false 'Confermare il salvataggio del backup o la scelta di saltarlo.' ;; esac
            exec "$INSTALLER" install "$(param hash "$body")" "$c" ;;
   reboot)  exec "$INSTALLER" reboot ;;
   discard) exec "$INSTALLER" discard ;;
   *) json '400 Bad Request' false 'Azione non valida.' ;;
  esac ;;
 *) json '405 Method Not Allowed' false 'Metodo non ammesso.' ;;
esac
