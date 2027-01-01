#!/bin/bash
# join.sh <l|p> <out.mp4> [calm] : the 24 pieces of one shape with the sound. "calm" shows the same pictures at 25 a second instead of 30:
# a fifth slower for a version without a narrator, no picture repeated or invented, and the sound slowed with its pitch kept
cd "$(dirname "$0")"; R=30; A=sound.wav; for i in $(seq -w 0 23); do echo "file '$1-$i.mp4'"; done > final/$1.txt
if [ "$3" = calm ]; then R=25; A=calm.wav; ffmpeg -loglevel error -y -i sound.wav -af "rubberband=tempo=0.833333:transients=crisp:pitchq=quality,alimiter=limit=0.89:level=false" -ar 48000 $A; fi
ffmpeg -loglevel error -y -r $R -f concat -safe 0 -i final/$1.txt -i $A -map 0:v -map 1:a -r $R -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -profile:v high -c:a aac -b:a 192k -shortest -movflags +faststart "$2"
