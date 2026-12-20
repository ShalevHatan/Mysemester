#!/bin/bash
# usage: cut.sh dir name seg...   (seg = start-end or start-end@speed)
cd "$1"; out=$2; shift 2; fc=""; ins=""; i=0
for seg in "$@"; do sp=1; r=$seg; [[ $seg == *@* ]] && { sp=${seg#*@}; r=${seg%@*}; }
  fc+="[0:v]trim=${r%-*}:${r#*-},setpts=(PTS-STARTPTS)/$sp[s$i];"; ins+="[s$i]"; i=$((i+1)); done
ffmpeg -nostdin -loglevel error -y -i "$out.webm" -filter_complex "${fc}${ins}concat=n=$i:v=1[v]" -map "[v]" -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p -r 30 -an "$out.mp4"
echo "$out $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out.mp4")"
