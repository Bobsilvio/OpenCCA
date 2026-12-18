#!/bin/sh
# OpenCCA overlay installer, launched over Bluetooth from the installer page.
#
# It downloads the latest signed OpenCCA *overlay* release for this CCA, verifies
# the manifest signature and the checksum, decrypts the payload, and applies it
# ONTO the Tigo firmware already on this device with opencca_overlay_apply.sh.
# It never downloads, ships or rewrites Tigo's proprietary firmware, and it never
# reformats the flash. Options chosen on the page are applied after the install.
# The gateway reboots at the end.
#
# BusyBox wget does not validate TLS certificates, so the ECDSA signature on the
# release manifest is the only trust anchor. The matching public key is embedded
# below; a release that does not verify against it is refused. The signed
# manifest pins the PLAINTEXT sha256, so authenticity is checked after decrypt.
#
# The release artifact is AES-256-CBC encrypted. The first install has no key on
# the device yet, so the page passes the decryption password in OCCA_PASS. The
# key also travels inside the overlay (etc/opencca-release.key) so later
# dashboard updates decrypt on their own, with nothing typed in.
#
# The page launches it roughly as:
#   OPT_SSH=1 OPT_WEBPWD=1 OPT_TELNET=0 ROOTPW='...' OCCA_PASS='...' \
#       sh /tmp/mod.sh
# Progress: /tmp/opencca-install/log ; machine phase: /tmp/opencca-install/state

PATH=/usr/bin:/bin:/usr/sbin:/sbin
LC_ALL=C
export PATH LC_ALL
umask 022
set -f

REPO=Bobsilvio/OpenCCA
API_URL="https://api.github.com/repos/$REPO/releases?per_page=30"
DL_BASE="https://github.com/$REPO/releases/download"
WORK=/tmp/opencca-install
LOG=$WORK/log
STATE=$WORK/state
LOCK=$WORK.lock
PUBKEY=$WORK/opencca-update.pub
KEYFILE=$WORK/release.key
PKGDIR=$WORK/pkg
MAX_SIZE=16777216

# --- Options (the page exports these; these are the safe defaults) ----------
OPT_SSH=${OPT_SSH:-1}         # keep SSH enabled on every boot (image already does)
OPT_WEBPWD=${OPT_WEBPWD:-1}   # force the web password to the default $olar
OPT_TELNET=${OPT_TELNET:-0}   # start telnetd on port 2323 on every boot
ROOTPW=${ROOTPW:-}            # custom root password ('' = image default $olar)
WEBPW=${WEBPW:-}             # custom web password ('' = default $olar)
OCCA_PASS=${OCCA_PASS:-}      # overlay decryption password (from the page)

# ----------------------------------------------------------------------------
log()   { echo "[$(date '+%H:%M:%S')] $*" >> "$LOG"; }
state() { printf 'phase=%s\nmessage=%s\nstamp=%s\n' "$1" "$2" "$(date +%s)" > "$STATE.new" && mv "$STATE.new" "$STATE"; }
die()   { log "REFUSED: $1"; state refused "$1"; rm -f "$KEYFILE" 2>/dev/null; rmdir "$LOCK" 2>/dev/null; exit 1; }
field() { sed -n "s/^$1=//p" "$2" | head -n 1; }

# Re-launch detached so the Bluetooth command returns immediately.
if [ "${OPENCCA_DETACHED:-0}" != 1 ]; then
    mkdir -p "$WORK" || exit 1
    : > "$LOG"
    OPENCCA_DETACHED=1 export OPENCCA_DETACHED
    OPT_SSH=$OPT_SSH OPT_WEBPWD=$OPT_WEBPWD OPT_TELNET=$OPT_TELNET ROOTPW="$ROOTPW" WEBPW="$WEBPW" OCCA_PASS="$OCCA_PASS" \
        nohup sh "$0" </dev/null >>"$LOG" 2>&1 &
    echo "OpenCCA install started. Follow /tmp/opencca-install/log"
    exit 0
fi

mkdir -p "$WORK"
mkdir "$LOCK" 2>/dev/null || { log "another install is already running"; exit 1; }
state starting 'Checking the device...'
log "=== OpenCCA overlay install ==="

# --- 1. Preconditions: only a safe overlay install, never a reformat --------
. /etc/mgmtu_version 2>/dev/null
[ "$MGMTU_HARDWARE" = CCA2_iMX6 ] && [ "$MGMTU_FIRMWARE" = GLIBC_2.8 ] \
    || die 'Unsupported hardware; expected CCA2_iMX6 / GLIBC_2.8.'
grep -q 'ubi0:ffs /mnt/ffs ubifs rw,' /proc/mounts \
    || die '/mnt/ffs is not a writable UBIFS volume; use update_cca.py from a PC.'
[ ! -e /mnt/config/mnt_ffs_ro_detected ] && [ ! -e /mnt_ffs_ro_detected ] \
    || die 'A read-only flash was detected earlier; use update_cca.py from a PC.'
command -v openssl >/dev/null 2>&1 || die 'openssl is missing on this CCA.'
command -v tar >/dev/null 2>&1 || die 'tar is missing on this CCA.'
[ -n "$OCCA_PASS" ] || die 'No OpenCCA decryption key was provided by the installer page.'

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
# Only the -ct base this overlay is built for. The overlay applier re-checks the
# supported prefix list that travels in the package, so this is an early guard.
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

# --- 4. Download and verify the manifest ------------------------------------
state downloading "Downloading manifest for $TAG..."
wget -q -T 30 -O "$WORK/manifest.txt" "$DL_BASE/$TAG/manifest.txt" 2>/dev/null || die 'Cannot download the manifest.'
wget -q -T 30 -O "$WORK/manifest.txt.sig" "$DL_BASE/$TAG/manifest.txt.sig" 2>/dev/null || die 'Cannot download the signature.'
[ "$(stat -c %s "$WORK/manifest.txt")" -le 4096 ] || die 'Manifest too large.'
openssl dgst -sha256 -verify "$PUBKEY" -signature "$WORK/manifest.txt.sig" "$WORK/manifest.txt" 2>/dev/null \
    | grep -qx 'Verified OK' || die 'Manifest signature is INVALID: release rejected.'
log "manifest signature OK"

[ "$(field format "$WORK/manifest.txt")" = 1 ] || die 'Unknown manifest format.'
[ "$(field type "$WORK/manifest.txt")" = overlay ] || die 'Latest release is not an OpenCCA overlay.'
M_BUILD=$(field build "$WORK/manifest.txt"); M_FILE=$(field file "$WORK/manifest.txt")
M_SIZE=$(field size "$WORK/manifest.txt"); M_SHA=$(field sha256 "$WORK/manifest.txt")
[ "${TAG#v}" = "$M_BUILD" ] || die 'Manifest build does not match the tag.'
printf '%s' "$M_FILE" | grep -Eq '^[A-Za-z0-9._-]+$' || die 'Bad payload name in manifest.'
case "$M_SIZE" in ''|*[!0-9]*) die 'Bad payload size in manifest.' ;; esac
[ "$M_SIZE" -ge 1 ] && [ "$M_SIZE" -le "$MAX_SIZE" ] || die 'Payload size out of range.'
printf '%s' "$M_SHA" | grep -Eq '^[0-9a-f]{64}$' || die 'Bad payload sha256 in manifest.'
[ "$(order_of "$M_BUILD")" -ge 0 ] || die 'Unrecognised build number.'

# Encryption fields (this install path requires an encrypted overlay).
M_ENC=$(field encrypted "$WORK/manifest.txt")
M_ENC_KDF=$(field enc_kdf "$WORK/manifest.txt")
M_ENC_ITER=$(field enc_iter "$WORK/manifest.txt")
M_ENC_SIZE=$(field enc_size "$WORK/manifest.txt")
M_ENC_SHA=$(field enc_sha256 "$WORK/manifest.txt")
[ -n "$M_ENC" ] || die 'Release is not encrypted; this installer expects an encrypted overlay.'
printf '%s' "$M_ENC" | grep -Eq '^[A-Za-z0-9._-]+$' || die 'Bad encrypted payload name in manifest.'
case "$M_ENC_SIZE" in ''|*[!0-9]*) die 'Bad encrypted size in manifest.' ;; esac
[ "$M_ENC_SIZE" -ge 1 ] && [ "$M_ENC_SIZE" -le "$MAX_SIZE" ] || die 'Encrypted size out of range.'
printf '%s' "$M_ENC_SHA" | grep -Eq '^[0-9a-f]{64}$' || die 'Bad encrypted sha256 in manifest.'
case "$M_ENC_KDF" in
    pbkdf2) case "$M_ENC_ITER" in ''|*[!0-9]*) die 'Bad enc_iter in manifest.' ;; esac ;;
    legacy-md-sha256) ;;
    *) die "Unknown enc_kdf '$M_ENC_KDF' in manifest." ;;
esac

if [ -n "$CURRENT" ] && [ "$(order_of "$M_BUILD")" -lt "$(order_of "$CURRENT")" ]; then
    die "Latest release $M_BUILD is older than the installed $CURRENT."
fi

free=$(df -k /mnt/ffs | awk 'END{print $4}')
[ "$free" -ge $(( M_SIZE/1024 + M_ENC_SIZE/1024 + 8192 )) ] || die 'Not enough free space on /mnt/ffs.'

# --- 5. Download the encrypted payload, verify, decrypt ---------------------
state downloading "Downloading $M_ENC ($((M_ENC_SIZE/1024)) KiB)..."
wget -q -T 120 -O "$WORK/payload.enc" "$DL_BASE/$TAG/$M_ENC" 2>/dev/null || die 'Payload download failed.'
[ "$(stat -c %s "$WORK/payload.enc")" = "$M_ENC_SIZE" ] || die 'Encrypted size differs from the manifest.'
state verifying 'Verifying the encrypted payload...'
[ "$(sha256sum "$WORK/payload.enc" | awk '{print $1}')" = "$M_ENC_SHA" ] \
    || die 'Encrypted SHA-256 differs from the signed manifest: rejected.'
log "encrypted payload verified"

state verifying 'Decrypting...'
( umask 077; printf '%s' "$OCCA_PASS" > "$KEYFILE" ) || die 'Cannot stage the decryption key.'
if [ "$M_ENC_KDF" = pbkdf2 ]; then
    openssl enc -d -aes-256-cbc -pbkdf2 -iter "$M_ENC_ITER" -in "$WORK/payload.enc" -out "$WORK/payload.tgz" -pass file:"$KEYFILE" 2>/dev/null
else
    openssl enc -d -aes-256-cbc -md sha256 -in "$WORK/payload.enc" -out "$WORK/payload.tgz" -pass file:"$KEYFILE" 2>/dev/null
fi
rc=$?
rm -f "$KEYFILE"
[ "$rc" = 0 ] || die 'Decryption failed: wrong OpenCCA key or corrupt payload.'
[ "$(stat -c %s "$WORK/payload.tgz")" = "$M_SIZE" ] || die 'Decrypted size differs from the signed manifest.'
[ "$(sha256sum "$WORK/payload.tgz" | awk '{print $1}')" = "$M_SHA" ] \
    || die 'Decrypted content does not match the signed manifest: wrong key or tampered file.'
log "payload decrypted and verified: $M_BUILD"

# --- 6. Unpack and apply the overlay (adds only OpenCCA files, no reformat) --
rm -rf "$PKGDIR"; mkdir -p "$PKGDIR" || die 'Cannot create the package directory.'
tar xzf "$WORK/payload.tgz" -C "$PKGDIR" 2>/dev/null || die 'Cannot unpack the overlay payload.'
[ -f "$PKGDIR/opencca_overlay_apply.sh" ] || die 'Overlay payload is missing the installer script.'
[ -d "$PKGDIR/files" ] || die 'Overlay payload is missing its files tree.'

state installing "Installing OpenCCA $M_BUILD... do not power off."
log "running opencca_overlay_apply.sh"
sh "$PKGDIR/opencca_overlay_apply.sh" "$PKGDIR" >> "$LOG" 2>&1
rc=$?
log "overlay apply exit=$rc"
[ "$rc" = 0 ] && grep -q '^OVERLAY_OK$' "$LOG" \
    || die "overlay install failed (exit $rc); see the log. The CCA was not changed beyond what the log shows."

# Confirm the new tree really landed before touching options or rebooting.
grep -q "^opencca_build=$M_BUILD$" /mnt/ffs/etc/opencca-version 2>/dev/null \
    || die 'Installed overlay version does not match the release; aborting before reboot.'
log "overlay $M_BUILD installed"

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
rm -rf "$PKGDIR" 2>/dev/null
rmdir "$LOCK" 2>/dev/null
sync
sleep 2
/sbin/reboot
exit 0
