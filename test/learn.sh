#!/bin/sh
# 録音から重みを学習し直す(先に拍の位置、次にテンポ)。 learn.sh 音の置き場 python 作業フォルダ
set -e
R=$1;PY=$2;W=$3;cd "$(dirname "$0")/..";mkdir -p $W/dev $W/f $W/pos;rm -f $W/f/* $W/pos/*
all(){ P=;for k in 0 1 2 3;do node test/$1.mjs $R $W/dev $2 $k/4& P="$P $!";done;wait $P; }
DEV=$W/dev sh build.sh; all positions $W/pos; $PY test/train-positions.py $W/pos src/weights.ts
DEV=$W/dev sh build.sh; all features $W/f; $PY test/train.py $R $W/f src/weights.ts; DEV=$W/dev sh build.sh
