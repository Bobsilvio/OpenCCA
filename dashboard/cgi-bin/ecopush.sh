#!/bin/sh
# Eco Push — slows cloud upload after sunset (panel data).
# Called every 5 min via cron. Night = before sunrise or after sunset.
CONF="/mnt/ffs/www/opencca/ecopush.conf"
DCID_INI="/mnt/ffs/mgmtu/conf/dcid.ini"
STATE="/tmp/ecopush.mode"
AVGDIR="/mnt/ffs/data/daqs_avg"

enabled=0; day_freq=2400; night_freq=7200
[ -f "$CONF" ] && . "$CONF"
[ "$enabled" != "1" ] && exit 0

hhmm() { echo "$1" | awk -F: '{print $1*60+$2}'; }

TODAY=$(date '+%Y/%m/%d')
SUNDATA=$(awk -F',' -v today="$TODAY" '
    FNR==1{next}
    substr($1,1,10)==today{
        t=substr($1,12,5)
        if(rise=="")rise=t; set_=t
    }
    END{if(rise!="")printf "%s %s",rise,set_}
' "$AVGDIR"/*.csv 2>/dev/null)
SUNRISE=$(echo "$SUNDATA" | awk '{print $1}')
SUNSET=$(echo "$SUNDATA" | awk '{print $2}')

NOW_M=$(hhmm "$(date +%H:%M)")

if [ -n "$SUNRISE" ] && [ -n "$SUNSET" ]; then
    RISE_M=$(hhmm "$SUNRISE")
    SET_M=$(hhmm "$SUNSET")
    if [ "$NOW_M" -ge "$RISE_M" ] && [ "$NOW_M" -le "$SET_M" ]; then
        MODE="day"
    else
        MODE="night"
    fi
else
    MODE="night"
fi

if [ "$MODE" = "night" ]; then FREQ="$night_freq"; else FREQ="$day_freq"; fi

PREV=$(cat "$STATE" 2>/dev/null)
[ "$MODE" = "$PREV" ] && exit 0

mount -o remount,rw /mnt/ffs 2>/dev/null
sed -i "s/^LogUploadFreq=.*/LogUploadFreq=$FREQ/" "$DCID_INI"
sync
killall dcid 2>/dev/null
echo "$MODE" > "$STATE"
