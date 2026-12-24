#!/bin/sh
# OpenCCA process monitor CGI (port 8080, runs as root).
# GET  ?view=list                     JSON: processes + CPU/memory counters
# POST ?action=kill&pid=N&start=S&sig=TERM|KILL|HUP|INT|STOP|CONT
#      "start" is the process start time (field 22 of /proc/PID/stat) the page
#      saw: the kill is refused if the PID now belongs to another process.
# Same gate as the file manager: panel password required, same-origin POSTs
# (verified via Origin/Sec-Fetch-Site, else Referer vs Host). PID 1, kernel
# threads, the panel httpd and this CGI's own chain cannot be signalled.
PATH=/usr/bin:/bin:/usr/sbin:/sbin:/mnt/ffs/bin:/mnt/ffs/mgmtu/bin
LC_ALL=C; export PATH LC_ALL; umask 077; set -f

AUTH=/mnt/ffs/etc/opencca-auth
T=/tmp/opencca-ps.$$
# Full names: "set -f" is on, so a "*" here would remove nothing and every
# request would leave its files in /tmp, which is RAM.
trap 'rm -f "$T.st" "$T.u" "$T.c"' EXIT
trap 'exit 1' HUP INT TERM PIPE   # also when the browser goes away half way

hdr() { printf 'Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n'; }
fail() { printf 'Status: %s\r\n' "$1"; hdr; printf '{"ok":false,"code":"%s","message":"%s"}\n' "$2" "$3"; exit 0; }
ok() { hdr; printf '{"ok":true}\n'; exit 0; }
qp() { printf '%s' "${QUERY_STRING:-}" | tr '&' '\n' | sed -n "s/^$1=//p" | head -n 1; }

[ -s "$AUTH" ] && [ -n "${REMOTE_USER:-}" ] ||
    fail '403 Forbidden' noauth 'Set the panel password (Advanced page) to use the process monitor.'

# PID of the panel httpd (port 8080), as S083_OpenCCA finds it.
panel_pid() { netstat -tlnp 2>/dev/null | awk '$4 ~ /:8080$/ { split($NF, a, "/"); print a[1]; exit }'; }

# Every process between this CGI and init: killing one would cut the panel off.
is_ancestor() {
    _a=$$
    while [ "${_a:-0}" -gt 1 ]; do
        [ "$_a" = "$1" ] && return 0
        { IFS= read -r _s < "/proc/$_a/stat"; } 2>/dev/null || return 1
        set -- "$1" ${_s##*) }
        _a=$3
    done
    return 1
}

do_list() {
    # A few commands that read all of /proc at once. One or two per process
    # would take most of a second of this small CPU at every refresh.
    # A process may end meanwhile: its reads fail quietly and it is skipped.
    esc='s/\\/\\\\/g; s/"/\\"/g'
    set +f
    cat /proc/[0-9]*/stat 2>/dev/null | sed "$esc" > "$T.st"
    grep -H '^Uid:' /proc/[0-9]*/status 2>/dev/null > "$T.u"
    head -v -c 600 /proc/[0-9]*/cmdline 2>/dev/null | tr '\000\t' '  ' | sed "$esc" > "$T.c"
    set -f
    hdr
    awk -v ST="$T.st" -v UF="$T.u" -v CF="$T.c" -v me="$$" '
        function cln(s) { gsub(/[[:cntrl:]]/, "", s); return s }
        FILENAME == "/etc/passwd" { split($0, a, ":"); if (!(a[3] in un)) un[a[3]] = a[1]; next }  # first name wins: Tigo has root and testfixture on UID 0
        FILENAME == "/proc/stat" { n = split($0, w, " "); if (w[1] == "cpu") { tot = 0; for (i = 2; i <= n; i++) tot += w[i]; idle = w[5] + w[6] } next }
        FILENAME == "/proc/meminfo" { split($0, w, " "); mem[w[1]] = w[2]; next }
        FILENAME == "/proc/uptime" { split($0, w, " "); up = w[1]; next }
        FILENAME == UF { split($0, a, "/"); split($0, w, /[ \t]+/); uid[a[3] + 0] = w[2]; next }
        FILENAME == CF {
            if ($0 ~ /^==> \/proc\/[0-9]+\/cmdline <==$/) { split($0, a, "/"); cur = a[3] + 0 }
            else if (cur) cmd[cur] = cmd[cur] $0 " "
            next
        }
        FILENAME == ST {
            # pid (comm) state ppid pgrp session tty tpgid flags minflt cminflt majflt cmajflt utime stime
            # cutime cstime prio nice threads itreal start vsize rss ...  comm may hold spaces and brackets.
            i = index($0, "("); if (!match($0, /.*\) /) || !i) next
            pid = $0 + 0; rest = substr($0, RLENGTH + 1)
            if (split(rest, f, " ") < 22) next
            cnt++; P[cnt] = pid; R[cnt] = rest; N[cnt] = substr($0, i + 1, RLENGTH - i - 2); pp[pid] = f[2] + 0
        }
        END {
            for (a = me + 0; a > 1 && !(a in anc); a = pp[a]) anc[a] = 1
            printf "{\"ok\":true,\"procs\":["
            for (j = 1; j <= cnt; j++) {
                pid = P[j]; split(R[j], f, " "); ppid = f[2] + 0
                if (ppid == me + 0) continue   # the commands of this very reading
                c = cmd[pid]; gsub(/^ +| +$/, "", c)
                k = int(f[7] / 2097152) % 2    # PF_KTHREAD: a zombie has no command line either
                prot = 0; if (pid == 1 || k || (pid in anc)) prot = 1
                name = uid[pid]; if (name in un) name = un[name]
                printf "%s{\"pid\":%d,\"ppid\":%d,\"u\":\"%s\",\"st\":\"%s\",\"n\":\"%s\",\"c\":\"%s\",\"t\":%.0f,\"th\":%d,\"start\":%.0f,\"vsz\":%.0f,\"rss\":%.0f,\"k\":%d,\"p\":%d}", sep, pid, ppid, cln(name), f[1], cln(N[j]), cln(c), f[12] + f[13], f[18], f[20], f[21] / 1024, f[22] * 4, k, prot
                sep = ","
            }
            ma = mem["MemFree:"] + mem["Buffers:"] + mem["Cached:"]
            if ("MemAvailable:" in mem) ma = mem["MemAvailable:"]
            printf "],\"cpu_total\":%.0f,\"cpu_idle\":%.0f,\"uptime\":%.0f,\"mem_total\":%.0f,\"mem_avail\":%.0f}\n", tot, idle, up, mem["MemTotal:"], ma
        }' /etc/passwd /proc/stat /proc/meminfo /proc/uptime "$T.u" "$T.c" "$T.st"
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
    [ "$pid" -gt 2 ] && [ $(( $7 & 2097152 )) = 0 ] || fail '403 Forbidden' protected 'Kernel threads and init cannot be signalled.'
    [ "$1" != Z ] || fail '409 Conflict' zombie 'The process has already ended and waits for its parent to collect it.'
    is_ancestor "$pid" && fail '403 Forbidden' protected 'This process runs the panel itself.'
    case "$pid" in "$(panel_pid)") fail '403 Forbidden' protected 'This process runs the panel itself.' ;; esac
    kill -s "$sig" "$pid" 2>/dev/null || fail '500 Internal Server Error' killfail "kill -$sig $pid failed."
    ok
}

case "$REQUEST_METHOD" in
    GET)
        case "$(qp view)" in list) do_list ;; *) fail '400 Bad Request' badreq 'Invalid view.' ;; esac ;;
    POST)
        # Same-origin guard (CSRF). Old BusyBox httpd (<=1.21) drops Origin and
        # Sec-Fetch-Site but forwards Host and Referer; newer versions forward
        # all. Trust the first signal present; refuse when none can be verified.
        if [ -n "${HTTP_ORIGIN:-}" ]; then
            case "$HTTP_ORIGIN" in "http://$HTTP_HOST"|"https://$HTTP_HOST") ;; *) fail '403 Forbidden' cross 'Cross-site request refused.' ;; esac
        elif [ -n "${HTTP_SEC_FETCH_SITE:-}" ]; then
            case "$HTTP_SEC_FETCH_SITE" in same-origin|none) ;; *) fail '403 Forbidden' cross 'Cross-site request refused.' ;; esac
        else
            case "${HTTP_REFERER:-}" in "http://$HTTP_HOST"|"https://$HTTP_HOST"|"http://$HTTP_HOST/"*|"https://$HTTP_HOST/"*) ;; *) fail '403 Forbidden' cross 'Cross-site request refused.' ;; esac
        fi
        case "$(qp action)" in kill) do_kill ;; *) fail '400 Bad Request' badreq 'Invalid action.' ;; esac ;;
    *) fail '405 Method Not Allowed' badreq 'Method not allowed.' ;;
esac
