#!/bin/sh
# OpenCCA installer, launched over Bluetooth from the installer page.
#
# It downloads the latest signed OpenCCA release for this CCA, verifies the
# signature and checksum, then installs it with an internal backup and WITHOUT
# reformatting the flash. Options chosen on the page are applied after the
# install. The gateway reboots at the end.
#
# BusyBox wget does not validate TLS certificates, so the ECDSA signature on the
# release manifest is the only trust anchor. The matching public key is embedded
# below; a release that does not verify against it is refused.
#
# This script is deliberately conservative: it refuses (instead of reformatting)
# whenever a safe overlay install is not possible, and it never touches the Tigo
# cloud key. For a CCA where this refuses, use update/update_cca.py from a PC.
#
# The page launches it roughly as:
#   OPT_SSH=1 OPT_WEBPWD=1 OPT_TELNET=0 ROOTPW='...' WEBPW='...' \
#       sh /tmp/mod.sh
# Progress: /tmp/opencca-install/log ; machine phase: /tmp/opencca-install/state

PATH=/usr/bin:/bin:/usr/sbin:/sbin
LC_ALL=C
export PATH LC_ALL
umask 022
set -f

REPO=Bobsilvio/tigo-cca-firmware
API_URL="https://api.github.com/repos/$REPO/releases?per_page=30"
DL_BASE="https://github.com/$REPO/releases/download"
WORK=/tmp/opencca-install
LOG=$WORK/log
STATE=$WORK/state
LOCK=$WORK.lock
PUBKEY=$WORK/opencca-update.pub
MAX_SIZE=16777216

# --- Options (the page exports these; these are the safe defaults) ----------
OPT_SSH=${OPT_SSH:-1}         # keep SSH enabled on every boot (image already does)
OPT_WEBPWD=${OPT_WEBPWD:-1}   # force the web password to the default $olar
OPT_TELNET=${OPT_TELNET:-0}   # start telnetd on port 2323 on every boot
ROOTPW=${ROOTPW:-}            # custom root password ('' = image default $olar)
WEBPW=${WEBPW:-}             # custom web password ('' = default $olar)

# ----------------------------------------------------------------------------
log()   { echo "[$(date '+%H:%M:%S')] $*" >> "$LOG"; }
state() { printf 'phase=%s\nmessage=%s\nstamp=%s\n' "$1" "$2" "$(date +%s)" > "$STATE.new" && mv "$STATE.new" "$STATE"; }
die()   { log "REFUSED: $1"; state refused "$1"; rmdir "$LOCK" 2>/dev/null; exit 1; }
field() { sed -n "s/^$1=//p" "$2" | head -n 1; }

# Re-launch detached so the Bluetooth command returns immediately.
if [ "${OPENCCA_DETACHED:-0}" != 1 ]; then
    mkdir -p "$WORK" || exit 1
    : > "$LOG"
    OPENCCA_DETACHED=1 export OPENCCA_DETACHED
    OPT_SSH=$OPT_SSH OPT_WEBPWD=$OPT_WEBPWD OPT_TELNET=$OPT_TELNET ROOTPW="$ROOTPW" WEBPW="$WEBPW" \
        nohup sh "$0" </dev/null >>"$LOG" 2>&1 &
    echo "OpenCCA install started. Follow /tmp/opencca-install/log"
    exit 0
fi

mkdir -p "$WORK"
mkdir "$LOCK" 2>/dev/null || { log "another install is already running"; exit 1; }
state starting 'Checking the device...'
log "=== OpenCCA install ==="

# --- 1. Preconditions: only a safe overlay install, never a reformat --------
. /etc/mgmtu_version 2>/dev/null
[ "$MGMTU_HARDWARE" = CCA2_iMX6 ] && [ "$MGMTU_FIRMWARE" = GLIBC_2.8 ] \
    || die 'Unsupported hardware; expected CCA2_iMX6 / GLIBC_2.8.'
grep -q 'ubi0:ffs /mnt/ffs ubifs rw,' /proc/mounts \
    || die '/mnt/ffs is not a writable UBIFS volume; use update_cca.py from a PC.'
[ ! -e /mnt/config/mnt_ffs_ro_detected ] && [ ! -e /mnt_ffs_ro_detected ] \
    || die 'A read-only flash was detected earlier; use update_cca.py from a PC.'
cat /sys/class/ubi/ubi0_*/name 2>/dev/null | grep -q '^backup$' \
    || die 'No internal backup volume; use update_cca.py from a PC.'
command -v openssl >/dev/null 2>&1 || die 'openssl is missing on this CCA.'

# --- 2. Public key used to verify the release manifest ----------------------
cat > "$PUBKEY" <<'PUBKEY_EOF'
-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAETXfpU5+jAMU4PQ9cNRSp6iuvY+8T
muU619rcOXFqO2pYho1Al8Wj1pfDN3YwEbBe/tkY80ItzgPSLJKU0wL3pA==
-----END PUBLIC KEY-----
PUBKEY_EOF

# order_of 4.0.8-ct[-N] -> comparable integer (vendor build ct = ...000)
order_of() {
    printf '%s\n' "$1" | awk -F- '{split($1,v,".");n=($2=="ct"&&$3~/^[0-9]+$/)?$3:0;if($2!="ct"||v[3]==""||n>999||v[2]>99||v[3]>99){print -1;exit}printf "%d%02d%02d%03d\n",v[1],v[2],v[3],n}'
}
valid_tag() { printf '%s' "$1" | grep -Eq '^v?[0-9]+\.[0-9]+\.[0-9]+-ct(-[0-9]+)?$'; }

# --- 3. Find the newest signed release --------------------------------------
state checking 'Looking for the latest OpenCCA release...'
CURRENT=$(sed -n 's/^export TIGO_BUILD=//p' /mnt/ffs/mgmtu/res/version 2>/dev/null | head -n 1 | tr -cd 'A-Za-z0-9._-')
log "current build: ${CURRENT:-unknown}"
[ -n "$CURRENT" ] || die 'Cannot read the current firmware version.'
# Only the -ct variant this image is built for. Installing on another Tigo build
# could damage it, so refuse anything that is not already 4.0.8-ct[-N].
case "$CURRENT" in
    4.0.8-ct|4.0.8-ct-[0-9]*) ;;
    *) die "This installer only supports a CCA already running 4.0.8-ct (found $CURRENT). Update it to Tigo 4.0.8 first." ;;
esac
wget -q -T 30 -O "$WORK/releases.json" "$API_URL" 2>/dev/null \
    || die 'Cannot reach GitHub; check the CCA internet connection.'
grep -o '"browser_download_url"[[:space:]]*:[[:space:]]*"[^"]*/manifest\.txt"' "$WORK/releases.json" \
    | sed 's/.*"\([^"]*\)"$/\1/' | sed -n 's#.*/download/\([^/]*\)/manifest\.txt$#\1#p' | head -n 15 > "$WORK/tags"

BEST= BEST_ORD=-1
while IFS= read -r tag; do
    valid_tag "$tag" || continue
    ord=$(order_of "${tag#v}")
    [ "$ord" -gt "$BEST_ORD" ] && { BEST=$tag; BEST_ORD=$ord; }
done < "$WORK/tags"
[ -n "$BEST" ] || die 'No signed OpenCCA release published yet.'
TAG=$BEST
log "latest release: $TAG"

# --- 4. Download and verify manifest, then the image ------------------------
state downloading "Downloading manifest for $TAG..."
wget -q -T 30 -O "$WORK/manifest.txt" "$DL_BASE/$TAG/manifest.txt" 2>/dev/null || die 'Cannot download the manifest.'
wget -q -T 30 -O "$WORK/manifest.txt.sig" "$DL_BASE/$TAG/manifest.txt.sig" 2>/dev/null || die 'Cannot download the signature.'
[ "$(stat -c %s "$WORK/manifest.txt")" -le 4096 ] || die 'Manifest too large.'
openssl dgst -sha256 -verify "$PUBKEY" -signature "$WORK/manifest.txt.sig" "$WORK/manifest.txt" 2>/dev/null \
    | grep -qx 'Verified OK' || die 'Manifest signature is INVALID: release rejected.'
log "manifest signature OK"

[ "$(field format "$WORK/manifest.txt")" = 1 ] || die 'Unknown manifest format.'
[ "$(field type "$WORK/manifest.txt")" = image ] || die 'Latest release is not a full image.'
M_BUILD=$(field build "$WORK/manifest.txt"); M_FILE=$(field file "$WORK/manifest.txt")
M_SIZE=$(field size "$WORK/manifest.txt"); M_SHA=$(field sha256 "$WORK/manifest.txt")
[ "${TAG#v}" = "$M_BUILD" ] || die 'Manifest build does not match the tag.'
printf '%s' "$M_FILE" | grep -Eq '^[A-Za-z0-9._-]+$' || die 'Bad payload name in manifest.'
case "$M_SIZE" in ''|*[!0-9]*) die 'Bad payload size in manifest.' ;; esac
[ "$M_SIZE" -ge 1 ] && [ "$M_SIZE" -le "$MAX_SIZE" ] || die 'Payload size out of range.'
printf '%s' "$M_SHA" | grep -Eq '^[0-9a-f]{64}$' || die 'Bad payload sha256 in manifest.'
[ "$(order_of "$M_BUILD")" -ge 0 ] || die 'Unrecognised build number.'

if [ -n "$CURRENT" ] && [ "$(order_of "$M_BUILD")" -lt "$(order_of "$CURRENT")" ]; then
    die "Latest release $M_BUILD is older than the installed $CURRENT."
fi

free=$(df -k /mnt/ffs | awk 'END{print $4}')
[ "$free" -ge $(( M_SIZE/1024*3 + 24576 )) ] || die 'Not enough free space on /mnt/ffs.'

state downloading "Downloading $M_FILE ($((M_SIZE/1024)) KiB)..."
wget -q -T 120 -O "$WORK/firmware.img" "$DL_BASE/$TAG/$M_FILE" 2>/dev/null || die 'Image download failed.'
[ "$(stat -c %s "$WORK/firmware.img")" = "$M_SIZE" ] || die 'Image size differs from the manifest.'
state verifying 'Verifying SHA-256...'
[ "$(sha256sum "$WORK/firmware.img" | awk '{print $1}')" = "$M_SHA" ] \
    || die 'Image SHA-256 differs from the signed manifest: rejected.'
log "image verified: $M_BUILD"

# --- 5. Make sure the installer will NOT reformat ---------------------------
# A full backup without reformat needs the backup volume to be large enough for
# the new image; otherwise install.sh would enable reformat. Refuse instead.
cd "$WORK" || die 'Work directory lost.'
tar jxf firmware.img install.sh install.dep mgmtu/res/version 2>/dev/null \
    || die 'Cannot read install.sh from the image.'
chmod 755 install.sh
# Hard guard: if install.sh decides to reformat (which would wipe config and the
# internal backup), refuse before the destructive step instead of proceeding.
grep -q '^    save_local_credentials$' install.sh \
    || die 'Unexpected installer layout; use update_cca.py from a PC.'
sed -i '/^    save_local_credentials$/a\    if [ "$SHOULD_REFORMAT" = "1" ]; then echo "REFUSED: reformat required"; exit 97; fi' install.sh
grep -q 'REFUSED: reformat required' install.sh || die 'Could not install the reformat guard.'
if grep -q '^/mnt/backup ' /proc/mounts || mount -t ubifs ubi0:backup /mnt/backup 2>/dev/null; then :; fi
bkp_total=$(df -k /mnt/backup 2>/dev/null | awk 'END{print $2}')
[ -n "$bkp_total" ] && [ "$bkp_total" -gt 0 ] || die 'Backup volume not mounted.'
# BACKUP_SIZE ~ image + config + aux; require headroom or install.sh reformats.
need=$(( M_SIZE/1024 + 4096 ))
[ "$(( bkp_total * 94 / 100 ))" -ge "$(( need + 1000 ))" ] \
    || die 'Internal backup volume too small for a no-reformat install; use update_cca.py from a PC.'

# --- 6. Install (overlay + internal backup, no reformat) --------------------
state installing "Installing OpenCCA $M_BUILD... do not power off (about 2 minutes)."
log "running install.sh (INSTALL, backup=1, reformat=0)"
killall watch.sh 2>/dev/null
for task in /proc/[0-9]*; do
    exe=$(readlink "$task/exe" 2>/dev/null)
    case "$exe" in /mnt/ffs/mgmtu/bin/*) kill "${task##*/}" 2>/dev/null ;; esac
done
sleep 2
INSTALL_MODE=INSTALL SHOULD_BACKUP=1 SHOULD_REFORMAT=0 ./install.sh firmware.img >> "$LOG" 2>&1
rc=$?
log "install.sh exit=$rc"
# exit 98 = no Tigo cloud key on this CCA (would be lost); exit 3 = not newer.
[ "$rc" = 0 ] || die "install.sh failed (exit $rc); the CCA was not changed by the overlay beyond what the log shows."

# Confirm the new tree really landed before touching options or rebooting.
grep -q "^export TIGO_BUILD=$M_BUILD$" /mnt/ffs/mgmtu/res/version \
    || die 'Installed version does not match the image; aborting before reboot.'

# --- 7. Apply the options chosen on the page --------------------------------
state options 'Applying the chosen options...'
APPLY=/mnt/ffs/sbin/cca_recovery_apply.sh

set_root_pw() { # plaintext
    hash=$(printf '%s' "$1" | cryptpw -m sha512 2>/dev/null) || hash=$(printf '%s' "$1" | cryptpw 2>/dev/null)
    [ -n "$hash" ] || { log "cannot hash root password"; return 1; }
    if [ -x "$APPLY" ]; then "$APPLY" root "$hash" >> "$LOG" 2>&1; return $?; fi
    printf '%s\n' "root:$1" | chpasswd >> "$LOG" 2>&1
    sed -i "s#^root:[^:]*:#root:$hash:#" /mnt/ffs/etc/shadow 2>/dev/null
}
set_web_pw() { # plaintext
    hash=$(printf '%s' "$1" | cryptpw -m md5 2>/dev/null)
    [ -n "$hash" ] || { log "cannot hash web password"; return 1; }
    if [ -x "$APPLY" ]; then "$APPLY" web "$hash" >> "$LOG" 2>&1; return $?; fi
    sed -i "s#^/:Tigo:.*#/:Tigo:$hash#" /mnt/ffs/etc/httpd.conf 2>/dev/null
    [ -x /mnt/ffs/bin/copytoroot.sh ] && /mnt/ffs/bin/copytoroot.sh etc/httpd.conf >> "$LOG" 2>&1
}

if [ -n "$ROOTPW" ]; then
    log "setting custom root password"; set_root_pw "$ROOTPW" || log "root password not changed"
fi
if [ -n "$WEBPW" ]; then
    log "setting custom web password"; set_web_pw "$WEBPW" || log "web password not changed"
elif [ "$OPT_WEBPWD" = 1 ]; then
    log "forcing web password to default"; set_web_pw '$olar' || log "web password not changed"
fi

# SSH on every boot: the image ships START_SSH=y; only warn if it is missing.
if [ "$OPT_SSH" = 1 ]; then
    grep -q '^START_SSH=y' /mnt/ffs/etc/system.conf 2>/dev/null || log "WARNING: START_SSH=y not found in the image"
fi

# Telnet on every boot (opt-in): add to the persistent inittab in /mnt/ffs.
if [ "$OPT_TELNET" = 1 ]; then
    INITTAB=/mnt/ffs/etc/inittab
    if [ -f "$INITTAB" ] && ! grep -q 'telnetd .*-p 2323' "$INITTAB"; then
        echo '::respawn:/usr/sbin/telnetd -l /bin/sh -p 2323' >> "$INITTAB"
        [ -x /mnt/ffs/bin/copytoroot.sh ] && /mnt/ffs/bin/copytoroot.sh etc/inittab >> "$LOG" 2>&1
        log "telnet 2323 enabled on boot"
    fi
fi
sync

# --- 8. Reboot into the new firmware ----------------------------------------
state rebooting "OpenCCA $M_BUILD installed. Rebooting..."
log "install complete; rebooting"
rmdir "$LOCK" 2>/dev/null
sync
sleep 2
/sbin/reboot
exit 0
