#!/bin/sh
# Gets the bodies and the recorded movements: sh fetch.sh <folder>
set -e; mkdir -p "$1"; cd "$1"; B=https://huggingface.co/datasets/codepawl
for a in male-adult-02 security-male-01; do curl -sfLo $a.glb $B/rocketbox-avatars-glb/resolve/main/engine/$a/$a.glb; done
for s in Neutral_ID ArmsAboveHead_ID OnPhoneRight_ID; do curl -sfLo $s.glb $B/100style-glb/resolve/main/skeleton/$s/${s}_skeleton.glb; done
curl -sfLo 07_01.glb $B/cmu-mocap-glb/resolve/main/skeleton/07_01-walk/07_01-walk_skeleton.glb
curl -sfLo 08_01.glb $B/cmu-mocap-glb/resolve/main/skeleton/08_01-walk/08_01-walk_skeleton.glb
curl -sfLo 16_35.glb $B/cmu-mocap-glb/resolve/main/skeleton/16_35-run-jog/16_35-run-jog_skeleton.glb
