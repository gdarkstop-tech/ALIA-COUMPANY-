#!/bin/bash
# one.sh <l|p> <part> <parts> : one piece of the film; a finished piece is kept, so the work can go on after a stop
cd "$(dirname "$0")"; f=final/$1-$(printf %02d $2); [ -s $f.mp4 ] && exit 0
node shoot.cjs $1 film $f.tmp.mp4 $2 $3 1 > $f.log 2>&1 && ! grep -qE 'PAGE|CONSOLE|FAIL' $f.log && mv $f.tmp.mp4 $f.mp4 && echo "$1 $2 ok $(date +%T)" >> final/progress.txt || echo "$1 $2 FAILED" >> final/progress.txt
