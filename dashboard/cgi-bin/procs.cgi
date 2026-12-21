#!/bin/sh
# OpenCCA process monitor CGI (port 8080, runs as root).
# GET  ?view=list                     JSON: processes + CPU/memory counters
# POST ?action=kill&pid=N&start=S&sig=TERM|KILL|HUP|INT|STOP|CONT
#      "start" is the process start time (field 22 of /proc/PID/stat) the page
#      saw: the kill is refused if the PID now belongs to another process.
# Same gate as the file manager: panel password required, same-origin POSTs
# with X-Confirm: 1. PID 1, kernel threads, the panel httpd and this CGI's own
# chain cannot be signalled.
PATH=/usr/bin:/bin:/usr/sbin:/sbin:/mnt/ffs/bin:/mnt/ffs/mgmtu/bin
LC_ALL=C; export PATH LC_ALL; umask 077; set -f

AUTH=/mnt/ffs/etc/opencca-auth
T=/tmp/opencca-ps.$$
trap 'rm -f "$T".*' EXIT

hdr() { printf 'Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n'; }
fail() { printf 'Status: %s\r\n' "$1"; hdr; printf '{"ok":false,"code":"%s","message":"%s"}\n' "$2" "$3"; exit 0; }
ok() { hdr; printf '{"ok":true}\n'; exit 0; }
qp() { printf '%s' "${QUERY_STRING:-}" | tr '&' '\n' | sed -n "s/^$1=//p" | head -n 1; }

[ -s "$AUTH" ] && [ -n "${REMOTE_USER:-}" ] ||
    fail '403 Forbidden' noauth 'Set the panel password (Advanced page) to use the process monitor.'

# PID of the panel httpd (port 8080), as S083_OpenCCA finds it.
panel_pid() { netstat -tlnp 2>/dev/null | awk '$4 ~ /:8080$/ { split($NF, a, "/"); print a[1]; exit }'; }

do_list() {
    set +f
    # One line per process: pid TAB uid TAB comm TAB stat-after-comm TAB cmdline.
    # A process may end mid-loop: its reads fail quietly and it is skipped.
    for d in /proc/[0-9]*; do
        { IFS= read -r s < "$d/stat"; } 2>/dev/null || continue
        u=
        { while read -r k v _; do [ "$k" = Uid: ] && { u=$v; break; }; done < "$d/status"; } 2>/dev/null
        c=${s#*\(}; c=${c%\)*}
        printf '%s\t%s\t%s\t%s\t' "${d#/proc/}" "$u" "$c" "${s##*) }"
        tr '\000\n\t' '   ' < "$d/cmdline" 2>/dev/null; echo
    done | sed 's/\\/\\\\/g; s/"/\\"/g' > "$T.st"
    set -f
    hp=$(panel_pid)
    hdr
    awk -F'\t' -v hp="${hp:-0}" -v me="$$" -v par="$PPID" '
        function cln(s) { gsub(/[[:cntrl:]]/, "", s); return s }
        FILENAME == "/etc/passwd" { split($0, a, ":"); if (!(a[3] in un)) un[a[3]] = a[1]; next }  # first name wins: Tigo has root and testfixture on UID 0
        FILENAME == "/proc/stat" { n = split($0, w, " "); if (w[1] == "cpu") { tot = 0; for (i = 2; i <= n; i++) tot += w[i]; idle = w[5] + w[6] } next }
        FILENAME == "/proc/meminfo" { split($0, w, " "); mem[w[1]] = w[2]; next }
        FILENAME == "/proc/uptime" { split($0, w, " "); up = w[1]; next }
        {
            # $4 = state ppid pgrp session tty tpgid flags minflt cminflt majflt cmajflt utime stime cutime cstime prio nice threads itreal start vsize rss ...
            if (split($4, f, " ") < 22) next
            pid = $1 + 0; ppid = f[2] + 0; c = $5; sub(/ +$/, "", c)
            k = 0; if (pid == 2 || ppid == 2 || c == "") k = 1
            prot = 0; if (pid == 1 || k || pid == hp || pid == me || pid == par) prot = 1
            name = $2; if ($2 in un) name = un[$2]
            sep = ""; if (cnt) sep = ","; cnt++
            printf "%s{\"pid\":%d,\"ppid\":%d,\"u\":\"%s\",\"st\":\"%s\",\"n\":\"%s\",\"c\":\"%s\",\"t\":%.0f,\"th\":%d,\"start\":%.0f,\"vsz\":%.0f,\"rss\":%.0f,\"k\":%d,\"p\":%d}", sep, pid, ppid, cln(name), f[1], cln($3), cln(c), f[12] + f[13], f[18], f[20], f[21] / 1024, f[22] * 4, k, prot
        }
        BEGIN { printf "{\"ok\":true,\"procs\":[" }
        END {
            ma = mem["MemFree:"] + mem["Buffers:"] + mem["Cached:"]
            if ("MemAvailable:" in mem) ma = mem["MemAvailable:"]
            printf "],\"cpu_total\":%.0f,\"cpu_idle\":%.0f,\"uptime\":%.0f,\"mem_total\":%.0f,\"mem_avail\":%.0f,\"panel_pid\":%d}\n", tot, idle, up, mem["MemTotal:"], ma, hp
        }' /etc/passwd /proc/stat /proc/meminfo /proc/uptime "$T.st"
    exit 0
}

do_kill() {
    pid=$(qp pid); start=$(qp start); sig=$(qp sig)
    case "$pid" in ''|*[!0-9]*) fail '400 Bad Request' badreq 'Invalid PID.' ;; esac
    case "$start" in ''|*[!0-9]*) fail '400 Bad Request' badreq 'Invalid start time.' ;; esac
    case "$sig" in TERM|KILL|HUP|INT|STOP|CONT) ;; *) fail '400 Bad Request' badreq 'Invalid signal.' ;; esac
    { IFS= read -r s < "/proc/$pid/stat"; } 2>/dev/null || fail '404 Not Found' gone 'The process has already ended.'
    set -- ${s##*) }
    [ "${20}" = "$start" ] || fail '409 Conflict' gone 'The process has ended (the PID now belongs to another process).'
    ppid=$2
    [ "$pid" -gt 2 ] && [ "$ppid" != 2 ] || fail '403 Forbidden' protected 'Kernel threads and init cannot be signalled.'
    [ -s "/proc/$pid/cmdline" ] || fail '403 Forbidden' protected 'Kernel threads cannot be signalled.'
    case "$pid" in "$(panel_pid)"|"$$"|"$PPID") fail '403 Forbidden' protected 'This process runs the panel itself.' ;; esac
    kill -s "$sig" "$pid" 2>/dev/null || fail '500 Internal Server Error' killfail "kill -$sig $pid failed."
    ok
}

case "$REQUEST_METHOD" in
    GET)
        case "$(qp view)" in list) do_list ;; *) fail '400 Bad Request' badreq 'Invalid view.' ;; esac ;;
    POST)
        CROSS=
        case "${HTTP_SEC_FETCH_SITE:-same-origin}" in same-origin|none) ;; *) CROSS=1 ;; esac
        case "${HTTP_ORIGIN:-}" in ''|"http://$HTTP_HOST"|"https://$HTTP_HOST") ;; *) CROSS=1 ;; esac
        [ -z "$CROSS" ] && [ "${HTTP_X_CONFIRM:-}" = 1 ] || fail '403 Forbidden' cross 'Cross-site request refused.'
        case "$(qp action)" in kill) do_kill ;; *) fail '400 Bad Request' badreq 'Invalid action.' ;; esac ;;
    *) fail '405 Method Not Allowed' badreq 'Method not allowed.' ;;
esac
