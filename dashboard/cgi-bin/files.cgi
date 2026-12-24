#!/bin/sh
# OpenCCA file manager CGI (port 8080).
# The panel httpd runs as root, so the reach of this file manager is whatever
# the filesystems allow: a read-only mount (rootfs, /mnt/backup) refuses writes
# by itself, everything else can be read and changed.
#
# Safety rules:
# - only usable when the panel password is set (/mnt/ffs/etc/opencca-auth),
#   so an open panel never hands out root file access to the whole LAN;
# - POSTs must be same-origin (CSRF): Origin/Sec-Fetch-Site, else Referer vs Host;
# - /proc, /sys, /dev are read-only here; "/" , top-level dirs and mount points
#   cannot be deleted, moved or renamed;
# - files listed in /mnt/backup/checksums.txt (stock Tigo files under /mnt/ffs)
#   cannot be deleted/moved/renamed: the nightly ffs_check_revert.sh would
#   reformat /mnt/ffs. Overwriting one needs csum=1 and rewrites its checksum.
#
# GET  ?view=list&path=/dir            JSON listing
# GET  ?view=download&path=/file|/dir  file as attachment, dir as .tar.gz
# GET  ?view=read&path=/file           text body (<= 256 KiB) for the editor
# POST ?action=upload&path=/dir/name[&overwrite=1][&csum=1]   raw body = content
# POST ?action=mkdir&path=/dir/new
# POST ?action=mv&path=/src&dir=/dest[&name=new]   (rename = same dir)
# POST ?action=cp&path=/src&dir=/dest[&name=new]
# POST ?action=rm&path=/x
# POST ?action=chmod&path=/x&mode=755[&rec=1]
# POST ?action=chown&path=/x&owner=user[:group][&rec=1]
PATH=/usr/bin:/bin:/usr/sbin:/sbin:/mnt/ffs/bin:/mnt/ffs/mgmtu/bin
LC_ALL=C; export PATH LC_ALL; umask 022; set -f

AUTH=/mnt/ffs/etc/opencca-auth
CSUM=/mnt/backup/checksums.txt
FFS=/mnt/ffs
MAX_READ=262144
T=/tmp/opencca-fm.$$
# Full names: "set -f" is on, so a "*" here would remove nothing and every
# request would leave its files in /tmp, which is RAM.
trap 'rm -f "$T.s" "$T.l"' EXIT
trap 'exit 1' HUP INT TERM PIPE   # also when the browser goes away half way

hdr() { printf 'Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n'; }
jesc() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr -d '\000-\037'; }
ok() { hdr; printf '{"ok":true%s}\n' "${1:+,$1}"; exit 0; }
# fail STATUS CODE MESSAGE: CODE is a stable id the page translates.
fail() { printf 'Status: %s\r\n' "$1"; hdr; printf '{"ok":false,"code":"%s","message":"%s"}\n' "$2" "$(jesc "$3")"; exit 0; }

qp() { printf '%s' "${QUERY_STRING:-}" | tr '&' '\n' | sed -n "s/^$1=//p" | head -n 1; }
urldec() { printf '%b' "$(printf '%s' "$1" | sed 's/+/ /g; s/%\([0-9A-Fa-f][0-9A-Fa-f]\)/\\x\1/g')"; }

# getpath NAME -> sets P to a clean absolute path (no ., .., //, trailing /).
getpath() {
    _r=$(qp "$1")
    case "$_r" in *%00*|*%0[aAdD]*|*\\*) fail '400 Bad Request' badpath 'Invalid path.' ;; esac
    P=$(urldec "$_r")
    case "$P" in /*) ;; *) fail '400 Bad Request' badpath 'Path must be absolute.' ;; esac
    case "$P/" in */./*|*/../*) fail '400 Bad Request' badpath 'Path must not contain . or .. components.' ;; esac
    P=$(printf '%s' "$P" | sed 's#//*#/#g; s#\(.\)/$#\1#')
}
# getname NAME -> N: one path component, or empty.
getname() {
    _r=$(qp "$1")
    case "$_r" in *%00*|*%0[aAdD]*|*\\*|*%2[fF]*) fail '400 Bad Request' badname 'Invalid name.' ;; esac
    N=$(urldec "$_r")
    case "$N" in */*|.|..) fail '400 Bad Request' badname 'Invalid name.' ;; esac
}

# Resolve directory symlinks but keep the last component (act on a link, not its target).
realp() {
    case "$1" in /) printf /; return ;; esac
    _d=$(readlink -f "${1%/*}/" 2>/dev/null) || _d=${1%/*}
    [ "$_d" = / ] && _d=
    printf '%s/%s' "$_d" "${1##*/}"
}

# mntinfo PATH -> "ro|fstype|mountpoint" of the filesystem holding PATH.
mntinfo() {
    awk -v p="$1" '{ m = $2
        if (m == "/" || p == m || index(p, m "/") == 1) {
            if (length(m) >= bl) { bl = length(m); best = m; fs = $3; o = $4 }
        } }
        END { ro = 0; if (o ~ /(^|,)ro(,|$)/) ro = 1; print ro "|" fs "|" best }' /proc/mounts
}
is_mountpoint() { awk -v p="$1" '$2 == p { f = 1 } END { exit !f }' /proc/mounts; }

# Space left (KiB) on the filesystem holding $1.
avail_kb() { df -k "$1" 2>/dev/null | awk 'NR > 1 { a = $(NF-2) } END { print a + 0 }'; }

# prot REALPATH -> 0 not protected, 1 checksummed file, 2 dir holding checksummed files.
prot() {
    case "$1" in "$FFS") _r= ;; "$FFS"/*) _r=${1#"$FFS"/} ;; *) echo 0; return ;; esac
    [ -f "$CSUM" ] || { echo 0; return; }
    awk -v r="$_r" '{ i = index($0, ":"); k = substr($0, 1, i - 1)
        if (k == r) { print 1; f = 1; exit }
        if (r == "" || index(k, r "/") == 1) { print 2; f = 1; exit } }
        END { if (!f) print 0 }' "$CSUM"
}

# Writes are refused on kernel filesystems; removal also on /, top-level dirs, mount points.
guard_write() {
    case "$1" in /proc|/proc/*|/sys|/sys/*|/dev|/dev/*) fail '403 Forbidden' kernelfs "Kernel filesystem, read-only here: $1" ;; esac
    [ "$(mntinfo "$1" | cut -d'|' -f1)" = 1 ] && fail '409 Conflict' readonly "Read-only filesystem: $1"
    return 0
}
guard_remove() {
    guard_write "$1"
    case "$1" in /|/*/*) ;; *) fail '403 Forbidden' system "Top-level directory, not allowed: $1" ;; esac
    [ "$1" = / ] && fail '403 Forbidden' system 'Not allowed on /.'
    is_mountpoint "$1" && fail '403 Forbidden' system "Mount point, not allowed: $1"
    case "$(prot "$(realp "$1")")" in
        1) fail '409 Conflict' csumfile "Stock Tigo file (checksummed): deleting or moving it makes the nightly check wipe /mnt/ffs." ;;
        2) fail '409 Conflict' csumdir "Holds stock Tigo files (checksummed): deleting or moving it makes the nightly check wipe /mnt/ffs." ;;
    esac
    return 0
}

# Rewrite the checksum line of /mnt/ffs/REL after its content changed.
csum_update() {
    _rel=${1#"$FFS"/}
    _h=$(sha256sum "$1" | cut -d' ' -f1)
    [ ${#_h} = 64 ] || return 1
    _rw=0
    if ! mount | grep -q 'on /mnt/backup .*[(,]rw[,)]'; then
        mount -o remount,rw /mnt/backup 2>/dev/null || return 1
        _rw=1
    fi
    awk -v r="$_rel" -v h="$_h" '{ i = index($0, ":"); if (substr($0, 1, i - 1) == r) $0 = r ":" h; print }' \
        "$CSUM" > "$CSUM.fm" && mv "$CSUM.fm" "$CSUM"
    _rc=$?
    sync
    [ $_rw = 1 ] && mount -o remount,ro /mnt/backup 2>/dev/null
    [ $_rc = 0 ] && grep -q "^$_rel:$_h\$" "$CSUM"
}

safe_fname() { printf '%s' "$1" | tr -c 'A-Za-z0-9._-' '_'; }

# ---------------------------------------------------------------- auth gate
[ -s "$AUTH" ] && [ -n "${REMOTE_USER:-}" ] ||
    fail '403 Forbidden' noauth 'Set the panel password (Advanced page) to use the file manager.'

# ---------------------------------------------------------------- views
do_list() {
    getpath path
    [ -d "$P" ] || fail '404 Not Found' notdir "Not a directory: $P"
    R=$(readlink -f "$P" 2>/dev/null) || R=$P
    cd "$P" 2>/dev/null || fail '403 Forbidden' denied "Cannot open: $P"
    MI=$(mntinfo "$R")
    pre=-; cs=/dev/null
    case "$R" in "$FFS") pre= ;; "$FFS"/*) pre=${R#"$FFS"/}/ ;; esac
    [ "$pre" != - ] && [ -f "$CSUM" ] && cs=$CSUM
    esc='s/\\/\\\\/g; s/"/\\"/g'
    set +f
    # Two marked lines per entry: R = its data, L = 'name' -> 'link target'.
    m=$(printf '\001')
    stat -c "${m}R|%F|%a|%A|%U|%G|%s|%Y|%n
${m}L|%N" -- * .[!.]* ..?* 2>/dev/null | sed "$esc" > "$T.s"
    for n in * .[!.]* ..?*; do   # links to folders; builtins only, /usr/bin has 300 links
        [ -L "$n" ] && [ -d "$n" ] && printf '%s\n' "$n"
    done | sed "$esc" > "$T.l"
    set -f
    hdr
    printf '{"ok":true,"path":"%s","real":"%s","ro":%s,"fs":"%s","mnt":"%s","total":%s,"avail":%s,"entries":[' \
        "$(jesc "$P")" "$(jesc "$R")" "${MI%%|*}" "$(printf '%s' "$MI" | cut -d'|' -f2)" "$(jesc "${MI##*|}")" \
        "$(df -k . 2>/dev/null | awk 'NR > 1 { t = $(NF-4) } END { print t + 0 }')" "$(avail_kb .)"
    awk -F'|' -v CS="$cs" -v LK="$T.l" -v pre="$pre" '
        FILENAME == CS { i = index($0, ":"); k = substr($0, 1, i - 1)
            if (pre == "" || index(k, pre) == 1) {
                r = substr(k, length(pre) + 1); j = index(r, "/")
                if (j == 0) pf[r] = 1; else pd[substr(r, 1, j - 1)] = 1 }
            next }
        FILENAME == LK { ld[$0] = 1; next }
        /^\001R\|/ { rec = substr($0, 4); next }
        /^\001L\|/ && rec != "" {
            link = substr($0, 4); $0 = rec; rec = ""
            n = $8; for (i = 9; i <= NF; i++) n = n "|" $i
            raw = n; gsub(/[[:cntrl:]]/, "", n)
            if (n == "" || n == "." || n == "..") next
            t = "o"
            if ($1 ~ /^directory/) t = "d"
            else if ($1 ~ /^symbolic/) t = "l"
            else if ($1 ~ /^regular/) t = "f"
            else if ($1 ~ /^character/) t = "c"
            else if ($1 ~ /^block/) t = "b"
            else if ($1 ~ /^fifo/) t = "p"
            else if ($1 ~ /^socket/) t = "s"
            sep = ""; if (c) sep = ","; c++
            printf "%s{\"n\":\"%s\",\"t\":\"%s\",\"m\":\"%s\",\"p\":\"%s\",\"u\":\"%s\",\"g\":\"%s\",\"s\":%.0f,\"mt\":%.0f", sep, n, t, $2, $3, $4, $5, $6, $7
            if (t == "l") { x = substr(link, length(raw) + 8); x = substr(x, 1, length(x) - 1); gsub(/[[:cntrl:]]/, "", x); printf ",\"lt\":\"%s\",\"ld\":%d", x, ld[raw] + 0 }
            if (pf[n]) printf ",\"k\":1"
            else if (pd[n]) printf ",\"k\":2"
            printf "}"
        }' "$cs" "$T.l" "$T.s"
    printf ']}\n'
    exit 0
}

do_download() {
    getpath path
    case "$P" in /proc/*|/sys/*|/dev/*) [ -f "$P" ] || fail '403 Forbidden' kernelfs 'Only regular files can be downloaded from kernel filesystems.' ;; esac
    if [ -f "$P" ]; then
        [ -r "$P" ] || fail '403 Forbidden' denied "Cannot read: $P"
        sz=$(stat -c %s "$P" 2>/dev/null || echo 0)
        printf 'Content-Type: application/octet-stream\r\nContent-Disposition: attachment; filename="%s"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n' "$(safe_fname "${P##*/}")"
        # /proc-style files report size 0 but have content: no length then.
        [ "$sz" -gt 0 ] && printf 'Content-Length: %s\r\n' "$sz"
        printf '\r\n'
        exec cat "$P"
    elif [ -d "$P" ]; then
        case "$P" in /|/proc|/sys|/dev) fail '403 Forbidden' system 'This directory cannot be downloaded as an archive.' ;; esac
        name=${P##*/}
        printf 'Content-Type: application/gzip\r\nContent-Disposition: attachment; filename="%s.tar.gz"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n' "$(safe_fname "$name")"
        cd "${P%/*}/" 2>/dev/null || cd /
        tar -cf - "$name" 2>/dev/null | gzip -c
        exit 0
    fi
    fail '404 Not Found' notfound "Not found: $P"
}

do_read() {
    getpath path
    [ -f "$P" ] || fail '404 Not Found' notfile "Not a regular file: $P"
    sz=$(stat -c %s "$P" 2>/dev/null || echo 0)
    [ "$sz" -le $MAX_READ ] || fail '413 Payload Too Large' toobig 'File too large for the editor (max 256 KiB): download it instead.'
    printf 'Content-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n'
    exec head -c $MAX_READ "$P"
}

# ---------------------------------------------------------------- actions
do_upload() {
    getpath path
    case "$CONTENT_LENGTH" in ''|*[!0-9]*) fail '411 Length Required' badreq 'Missing Content-Length.' ;; esac
    dir=${P%/*}; [ -n "$dir" ] || dir=/
    [ -d "$dir" ] || fail '404 Not Found' notdir "Folder not found: $dir"
    [ "$P" != / ] && [ -n "${P##*/}" ] || fail '400 Bad Request' badname 'Missing file name.'
    guard_write "$P"
    [ -d "$P" ] && fail '409 Conflict' isdir "A folder with this name exists: $P"
    k=0
    if [ -e "$P" ] || [ -L "$P" ]; then
        [ "$(qp overwrite)" = 1 ] || fail '409 Conflict' exists "Already exists: $P"
        k=$(prot "$(realp "$P")")
        [ "$k" = 1 ] && [ "$(qp csum)" != 1 ] &&
            fail '409 Conflict' csumwrite 'Stock Tigo file (checksummed): confirm to overwrite it and update its checksum.'
    fi
    need=$(( (CONTENT_LENGTH + 1023) / 1024 ))
    case "$(realp "$dir")" in "$FFS"|"$FFS"/*) need=$(( need + 2048 )) ;; esac   # keep 2 MiB free on the flash
    [ "$(avail_kb "$dir")" -ge "$need" ] || fail '507 Insufficient Storage' nospace "Not enough space in $dir."
    tmp="$dir/.opencca-upload.$$"
    head -c "$CONTENT_LENGTH" > "$tmp" 2>/dev/null || { rm -f "$tmp"; fail '500 Internal Server Error' writefail "Write failed in $dir."; }
    [ "$(stat -c %s "$tmp" 2>/dev/null)" = "$CONTENT_LENGTH" ] || { rm -f "$tmp"; fail '400 Bad Request' partial 'Upload incomplete, try again.'; }
    if [ -f "$P" ]; then
        chmod "$(stat -c %a "$P")" "$tmp" 2>/dev/null
        chown "$(stat -c %u:%g "$P")" "$tmp" 2>/dev/null
    fi
    mv -f "$tmp" "$P" || { rm -f "$tmp"; fail '500 Internal Server Error' writefail "Cannot write: $P"; }
    sync
    if [ "$k" = 1 ]; then
        csum_update "$(realp "$P")" || fail '500 Internal Server Error' csumfail 'File written but its checksum could not be updated: fix /mnt/backup/checksums.txt before 01:05.'
        ok '"csum":true'
    fi
    ok
}

do_mkdir() {
    getpath path
    guard_write "$P"
    [ -e "$P" ] && fail '409 Conflict' exists "Already exists: $P"
    mkdir "$P" 2>/dev/null || fail '500 Internal Server Error' writefail "Cannot create: $P"
    ok
}

# mv/cp: P = source, D/N = destination folder and name.
dest() {
    getpath path; S=$P
    getpath dir; D=$P
    getname name; [ -n "$N" ] || N=${S##*/}
    [ -e "$S" ] || [ -L "$S" ] || fail '404 Not Found' notfound "Not found: $S"
    [ -d "$D" ] || fail '404 Not Found' notdir "Folder not found: $D"
    [ "$D" = / ] && DST=/$N || DST=$D/$N
    [ "$DST" = "$S" ] && fail '409 Conflict' same 'Source and destination are the same.'
    [ -e "$DST" ] || [ -L "$DST" ] && fail '409 Conflict' exists "Already exists: $DST"
    if [ -d "$S" ] && [ ! -L "$S" ]; then
        case "$(readlink -f "$D")/" in "$(readlink -f "$S")"/*) fail '409 Conflict' intoself 'Cannot put a folder inside itself.' ;; esac
    fi
    guard_write "$DST"
}

# Refuse when SRC does not fit on the filesystem of folder D (2 MiB stay free on the flash).
need_space() {
    need=$(du -sk "$1" 2>/dev/null | cut -f1); need=${need:-0}
    case "$(realp "$D")" in "$FFS"|"$FFS"/*) need=$(( need + 2048 )) ;; esac
    [ "$(avail_kb "$D")" -ge "$need" ] || fail '507 Insufficient Storage' nospace "Not enough space in $D."
}

do_mv() {
    dest
    guard_remove "$S"
    if [ "$(mntinfo "$(realp "$S")")" != "$(mntinfo "$(readlink -f "$D")")" ]; then
        # Another filesystem: copy first, delete the original only when the copy is complete.
        need_space "$S"
        cp -a "$S" "$DST" 2>/dev/null || { rm -rf "$DST"; fail '500 Internal Server Error' writefail "Move failed, nothing was changed: $S"; }
        sync
        rm -rf "$S" 2>/dev/null
        [ -e "$S" ] || [ -L "$S" ] && fail '500 Internal Server Error' leftover "Copied, but the original could not be deleted: $S"
        sync; ok
    fi
    mv "$S" "$DST" 2>/dev/null || fail '500 Internal Server Error' writefail "Move failed: $S"
    sync; ok
}

do_cp() {
    dest
    need_space "$S"
    cp -a "$S" "$DST" 2>/dev/null || { rm -rf "$DST"; fail '500 Internal Server Error' writefail "Copy failed: $S"; }
    sync; ok
}

do_rm() {
    getpath path
    [ -e "$P" ] || [ -L "$P" ] || fail '404 Not Found' notfound "Not found: $P"
    guard_remove "$P"
    rm -rf "$P" 2>/dev/null
    [ -e "$P" ] || [ -L "$P" ] && fail '500 Internal Server Error' writefail "Delete failed: $P"
    sync; ok
}

do_chmod() {
    getpath path
    [ -e "$P" ] || fail '404 Not Found' notfound "Not found: $P"
    guard_write "$P"
    m=$(qp mode)
    case "$m" in [0-7][0-7][0-7]|[0-7][0-7][0-7][0-7]) ;; *) fail '400 Bad Request' badmode 'Mode must be octal, e.g. 755.' ;; esac
    if [ "$(qp rec)" = 1 ] && [ -d "$P" ]; then chmod -R "$m" "$P"; else chmod "$m" "$P"; fi 2>/dev/null ||
        fail '500 Internal Server Error' writefail "chmod failed: $P"
    ok
}

do_chown() {
    getpath path
    [ -e "$P" ] || fail '404 Not Found' notfound "Not found: $P"
    guard_write "$P"
    o=$(urldec "$(qp owner)")
    case "$o" in ''|*[!A-Za-z0-9._:-]*|*:*:*|:*) fail '400 Bad Request' badowner 'Owner must be user or user:group.' ;; esac
    if [ "$(qp rec)" = 1 ] && [ -d "$P" ]; then chown -R "$o" "$P"; else chown "$o" "$P"; fi 2>/dev/null ||
        fail '500 Internal Server Error' writefail "chown failed (unknown user or group?): $o"
    ok
}

case "$REQUEST_METHOD" in
    GET)
        case "$(qp view)" in
            list) do_list ;;
            download) do_download ;;
            read) do_read ;;
            *) fail '400 Bad Request' badreq 'Invalid view.' ;;
        esac ;;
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
        case "$(qp action)" in
            upload) do_upload ;;
            mkdir) do_mkdir ;;
            mv) do_mv ;;
            cp) do_cp ;;
            rm) do_rm ;;
            chmod) do_chmod ;;
            chown) do_chown ;;
            *) fail '400 Bad Request' badreq 'Invalid action.' ;;
        esac ;;
    *) fail '405 Method Not Allowed' badreq 'Method not allowed.' ;;
esac
