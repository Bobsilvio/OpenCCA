#!/bin/sh
# CPU and memory counters for the top bar, on every page of the dashboard.
#
# Every open page asks for this every three seconds, so it starts no other program
# at all: shell built-ins only. Keep it that way, and keep it
# out of api.cgi, a far longer script for the shell to read.
#
# The kernel counts CPU time since boot. The browser works out the usage from two
# answers. t = all time, i = idle time (1/100 s), mt/ma = total/available KB.
c= u=0 n=0 s=0 i=0 w=0 q=0 sq=0 st=0 mt=0 ma=0
read -r c u n s i w q sq st rest < /proc/stat
while read -r k v rest; do
    case $k in
        MemTotal:) mt=$v ;;
        MemAvailable:) ma=$v; break ;;
    esac
done < /proc/meminfo
printf 'Content-Type: application/json\r\nCache-Control: no-store\r\n\r\n{"t":%s,"i":%s,"mt":%s,"ma":%s}\n' \
    $((u + n + s + i + w + q + sq + st)) $((i + w)) "$mt" "$ma"
