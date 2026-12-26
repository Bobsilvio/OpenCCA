#!/bin/sh
# OpenCCA diagnostic report: one plain-text file to attach to a GitHub issue.
#
# Read-only. The issue is public, so nothing personal may get in: the sections
# below never print panel names, WiFi names or user names, and everything then
# goes through mask(), which hides the serial number, MAC and IP addresses,
# password hashes and long hex identifiers that a log line could carry.
PATH=/usr/bin:/bin:/usr/sbin:/sbin
LC_ALL=C
export PATH LC_ALL
umask 077

FFS=/mnt/ffs
BKP=/mnt/backup
# Set while OpenCCA Test runs from RAM: our own files are there, not in the flash.
TEST=${OPENCCA_TEST:-}
OC_ETC=${TEST:-$FFS}/etc

fail() {
    # As a CGI, answer with HTTP headers; from a shell, just print the reason.
    if [ -n "${REQUEST_METHOD:-}" ]; then
        printf 'Status: 500 Internal Server Error\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\n\r\n%s\n' "$1"
    else
        printf 'report error: %s\n' "$1" >&2
    fi
    exit 0
}

[ "${REQUEST_METHOD:-GET}" = GET ] || fail 'Method not allowed.'
WORK=$(mktemp -d /tmp/opencca-report.XXXXXX) || fail 'Cannot create the work folder.'
trap 'rm -rf "$WORK"' EXIT
trap 'exit 1' INT TERM HUP

section() { printf '\n== %s ==\n' "$1"; }
yesno() { if "$@" >/dev/null 2>&1; then echo yes; else echo no; fi; }
short_sum() { sha256sum "$1" 2>/dev/null | cut -c1-10; }

# Identifiers of this device, as literal sed patterns.
id_rules() {
    {
        head -n 1 /mnt/id/unit_id 2>/dev/null
        cat /sys/class/net/*/address 2>/dev/null
        hostname 2>/dev/null
        head -n 1 $FFS/etc/opencca-auth 2>/dev/null | cut -d: -f1
    } | tr -d '\r' | while IFS= read -r id; do
        case "$id" in
            ''|?|??|???|00:00:00:00:00:00|localhost|admin|root|tigo|Tigo|opencca|OpenCCA) continue ;;
            *[!A-Za-z0-9:._-]*) continue ;;
        esac
        for v in "$id" "$(echo "$id" | tr -d ':-')"; do
            for w in "$v" "$(echo "$v" | tr a-z A-Z)" "$(echo "$v" | tr A-Z a-z)"; do
                printf 's/%s/<id>/g\n' "$(echo "$w" | sed 's/\./\\./g')"
            done
        done
    done
}

mask() {
    {
        id_rules
        cat <<'EOF'
s/([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}/<mac>/g
s/([0-9A-Fa-f]{1,4}:){3,}[0-9A-Fa-f:]*/<ip6>/g
s/([0-9]{1,3}\.){3}[0-9]{1,3}/<ip>/g
s/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]+/<email>/g
s/\$[0-9a-z]+\$[^ ]+/<hash>/g
s/([Pp][Aa][Ss][Ss][A-Za-z]*|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Ss][Kk]|[Ss][Ss][Ii][Dd])[=:].*/\1=<hidden>/
s/[0-9A-Fa-f]{12,}/<hex>/g
EOF
    } > "$WORK/mask.sed"
    sed -r -f "$WORK/mask.sed"
}

report() {
    FW=$(sed -n 's/^export TIGO_BUILD=//p' $FFS/mgmtu/res/version 2>/dev/null | head -n 1 | tr -cd 'A-Za-z0-9._-')
    SUPPORTED=no
    while IFS= read -r p; do
        [ -n "$p" ] || continue
        case "$FW" in "$p"*) SUPPORTED=yes ;; esac
    done < "$OC_ETC/opencca-supported" 2>/dev/null

    echo 'OpenCCA diagnostic report'
    echo 'Serial number, MAC and IP addresses, passwords and names are left out or masked.'
    echo 'Please read the file before you post it.'

    section Versions
    echo "OpenCCA:        $(sed -n 's/^opencca_build=//p' "$OC_ETC/opencca-version" 2>/dev/null)"
    echo "Mode:           $([ -n "$TEST" ] && echo 'test, nothing installed' || echo installed)"
    echo "Tigo firmware:  $FW (tested with OpenCCA: $SUPPORTED)"
    grep -E '^(export )?MGMTU_(TYPE|HARDWARE|FIRMWARE|KERNEL|INITRD)=' /etc/mgmtu_version 2>/dev/null
    echo "Kernel:         $(uname -r) $(uname -m)"
    grep -E '^(Hardware|Revision|model name)' /proc/cpuinfo 2>/dev/null | sort -u

    section State
    echo "Clock (UTC):    $(date -u '+%Y-%m-%d %H:%M:%S')"
    echo "Uptime:         $(awk '{printf "%d d %d h %d min", $1/86400, ($1%86400)/3600, ($1%3600)/60}' /proc/uptime)"
    echo "Load:           $(cut -d' ' -f1-3 /proc/loadavg)"
    # CCA temperature in whole degrees. The CCA2 has a thermal zone (1/1000 C), the
    # TigoBCC an ADC channel (1/10 C); the model without Wi-Fi has no sensor.
    cpu_temp() {
        t=$(cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null)
        case "${t#-}" in ''|*[!0-9]*) ;; *) echo $((t / 1000)); return ;; esac
        t=$(cat /sys/devices/ahb.0/apb.1/f804c000.adc/iio:device0/in_voltage0_raw 2>/dev/null)
        case "${t#-}" in ''|*[!0-9]*) return ;; esac
        [ "$(/mnt/ffs/bin/gpioaction --id 2>/dev/null)" = CCANOWIFI ] || echo $((t / 10))
    }
    T=$(cpu_temp)
    echo "CPU temp:       ${T:+$T C}"
    grep -E '^(MemTotal|MemFree|MemAvailable|Cached)' /proc/meminfo

    section Storage
    df -k 2>/dev/null | awk 'NR == 1 || $NF ~ /^\/(tmp|mnt\/(ffs|backup|config|usb))?$/'
    awk '$2 ~ /^\/mnt\/(ffs|backup|config|usb)$/ { split($4, o, ","); print $2, $3, o[1] }' /proc/mounts
    [ -e /mnt/config/mnt_ffs_ro_detected ] && echo 'WARNING: read-only flash detected earlier'

    section Hardware
    echo "Network:        $(ls /sys/class/net 2>/dev/null | tr '\n' ' ')"
    echo "Links up:       $(for i in /sys/class/net/*; do [ "$(cat "$i/carrier" 2>/dev/null)" = 1 ] && printf '%s ' "${i##*/}"; done)"
    echo "Display:        $(ls -d /dev/fb* /dev/lcd* /sys/class/graphics/fb* /sys/class/backlight/* 2>/dev/null | tr '\n' ' ')"
    for u in /sys/bus/usb/devices/*/idVendor; do
        [ -f "$u" ] || continue
        d=${u%/*}
        echo "USB:            $(cat "$u"):$(cat "$d/idProduct" 2>/dev/null) $(cat "$d/product" 2>/dev/null)"
    done

    section Services
    for s in dropbear telnetd httpd crond btserver meshdcd dcid tigocloudd datasyncd modbusd localdataserverd tailscaled; do
        printf '%-18s %s\n' "$s" "$(yesno pidof "$s")"
    done
    for p in 80 8080 8088; do printf 'port %-13s %s\n' "$p" "$(netstat -tln 2>/dev/null | grep -q ":$p " && echo open || echo closed)"; done

    section 'OpenCCA settings'
    OTA=$(sed -n 's/^MODE=//p' $FFS/etc/opencca-ota.conf 2>/dev/null | head -n 1)
    echo "Tigo updates:   ${OTA:-block}"
    echo "LAN access:     $(sh $FFS/sbin/opencca_lan_snat.sh status 2>/dev/null) (chosen: $(yesno test -f $FFS/etc/opencca-lan-enabled))"
    echo "Setup finished: $(yesno test -f $FFS/etc/opencca-setup-done)"
    echo "Panel login:    $(yesno test -s $FFS/etc/opencca-auth)"
    echo "SSH at boot:    $(yesno grep -q START_SSH=y $FFS/etc/system.conf)"
    echo "Boot scripts:   $(cd $FFS/etc/rc.d 2>/dev/null && ls -p | grep -v / | tr '\n' ' ')"

    section 'System backup'
    echo "Contains OpenCCA: $(yesno test -f $BKP/opencca-golden)"
    ls -l $BKP 2>/dev/null | awk 'NF >= 9 { print $5, $6, $7, $8, $9 }'
    cat $FFS/data/opencca-backup.state 2>/dev/null
    for f in /mnt/config/ffs_check_revert.log*; do
        [ -f "$f" ] && grep -q 'Starting firmware revert' "$f" && echo "Revert on $(date -u -r "$f" '+%Y-%m-%d %H:%M'): $(sed -n 2p "$f")"
    done

    # What the nightly Tigo check would find. A difference here means that the
    # next check restores the backup.
    section 'Files checked by Tigo every night'
    if [ -s $BKP/checksums.txt ]; then
        echo "List: $(grep -c : $BKP/checksums.txt) files, id $(short_sum $BKP/checksums.txt)"
        ( cd $FFS && grep : $BKP/checksums.txt | cut -d: -f1 | xargs sha256sum 2>/dev/null ) > "$WORK/sums"
        awk 'NR == FNR { h[$2] = $1; next }
             { i = index($0, ":"); if (!i) next
               f = substr($0, 1, i - 1); r = substr($0, i + 1); sub(/[ \r]+$/, "", r)
               if (!(f in h)) { print "missing: " f; n++ } else if (h[f] != r) { print "changed: " f; n++ } }
             END { print n + 0 " differences" }' "$WORK/sums" $BKP/checksums.txt
    else
        echo 'List not found'
    fi

    if [ -n "$TEST" ]; then
        section 'Would a real install fit?'
        n=0
        while IFS= read -r f; do
            grep -q "^$f:" $BKP/checksums.txt 2>/dev/null && { echo "tracked by Tigo: $f"; n=$((n + 1)); }
            [ -e "$FFS/$f" ] && echo "already there: $f"
        done < "$TEST/etc/files.lst"
        echo "$n of $(grep -c . "$TEST/etc/files.lst") files are tracked by Tigo (must be 0)"
        echo "iptables: $(yesno [ -x /usr/sbin/iptables -o -x /mnt/ffs/iptables/sbin/iptables ])  openssl: $(yesno command -v openssl)  cryptpw: $(yesno command -v cryptpw)"
        grep -q '^www/mgmtu.js:' $BKP/checksums.txt 2>/dev/null && echo 'www/mgmtu.js is tracked by Tigo'
    fi

    # Model and address only: the full name holds a code given by the Tigo cloud.
    section 'External meters (RS485 or Home Assistant bridge)'
    INI=$FFS/mgmtu/conf/modbus.ini
    echo "Set up by the bridge: $(yesno grep -q 'Tigo CCA Bridge' $INI)"
    awk -F= '{ sub(/\r$/, "") }
        function flush() { if (v != "") print v "|" a "|" p; v = a = p = "" }
        /^\[/ { flush() } /^Variables=/ { v = $2 } /^SlaveID=/ { a = $2 } /^DataPath=/ { p = $2 }
        END { flush() }' $INI 2>/dev/null | while IFS='|' read -r v a p; do
        f=$(ls "$p"/MODBUS.*.csv 2>/dev/null | tail -n 1)
        echo "$v, address $a, last reading: $([ -n "$f" ] && tail -n 1 "$f" | cut -d, -f1 || echo none)"
        [ -n "$f" ] && case "$v" in Tigo*) ;; *) echo "  power columns: $(head -n 1 "$f" | tr ',' '\n' | grep -iE 'pow|watt|kw$|^w' | grep -viE 'fact|demand|kwh' | head -n 12 | tr '\n' ' ')" ;; esac
    done

    section 'Solar data'
    N=$(ls $FFS/data/daqs/*.csv 2>/dev/null | tail -n 1)
    if [ -n "$N" ]; then
        echo "Panels:         $(head -n 1 "$N" | tr ',' '\n' | grep -c '_Pin$')"
        echo "Last reading:   $(tail -n 1 "$N" | cut -d, -f1)"
    else
        echo 'No data yet'
    fi
    echo "Topology saved: $(yesno test -s $FFS/data/topology.json)"

    section 'Last notifications'
    tail -n 30 $FFS/data/opencca/events.log 2>/dev/null | while IFS='	' read -r ts lv code detail; do
        echo "$(date -u -d "@$ts" '+%Y-%m-%d %H:%M' 2>/dev/null || echo "$ts") $lv $code $detail"
    done

    for f in /tmp/opencca-install/log /tmp/opencca-overlay/log $FFS/data/opencca-update/state $FFS/data/opencca-update/apply.log /tmp/cca-recovery-last.log; do
        [ -s "$f" ] || continue
        section "Log ${f##*/mnt/ffs/}"
        tail -n 40 "$f"
    done

    section 'Kernel errors'
    dmesg 2>/dev/null | grep -iE 'ubi.*(err|warn|bad)|nand.*(err|bad)|out of memory|oom|panic|i/o error' | tail -n 15

    # On a firmware we have never seen, the list of files tells how far it is
    # from the known ones. Names and short checksums only.
    if [ "$SUPPORTED" = no ]; then
        section 'Module firmware'
        ( cd $FFS/mgmtu/res/firmware 2>/dev/null && find . -type f | sort | sed 's#^\./##' )
        section 'Firmware files'
        [ -s "$WORK/sums" ] && awk '{ print substr($1, 1, 8), $2 }' "$WORK/sums"
    fi
    echo
    echo '== End =='
}

report > "$WORK/raw" 2>/dev/null
# Never send the raw text: if masking fails, there is no report.
mask < "$WORK/raw" > "$WORK/out" 2>/dev/null && grep -q '^== End ==$' "$WORK/out" || fail 'The report could not be prepared.'

# As a CGI (dashboard "Create file"), send the HTTP headers. Run straight from a
# root shell (wget this script, then `sh report.cgi`) it prints only the report,
# ready to copy and paste into a GitHub issue when the dashboard isn't up yet.
if [ -n "${REQUEST_METHOD:-}" ]; then
    printf 'Content-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n'
fi
cat "$WORK/out"
