#!/bin/sh
# 鳴り始めの重みを作り直す。 learn-onsets.sh 音の置き場 python 作業フォルダ
set -e
cd "$(dirname "$0")/.."; $2 -W ignore test/onset-truth.py $1; DEV=$3/dev sh build.sh; rm -rf $3/onf; node test/onset-features.mjs $1 $3/dev $3/onf; $2 test/train-onsets.py $1 $3/onf src/weights-onset.ts; DEV=$3/dev sh build.sh
