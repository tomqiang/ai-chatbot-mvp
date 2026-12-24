#!/bin/sh
# 弹橡皮和课桌乱斗用的字体（站酷快乐体，SIL OFL 许可），只留用得到的字。
# 界面文字改了就重新跑一次：pip install fonttools brotli && sh scripts/desk-font.sh ZCOOLKuaiLe_400Regular.ttf
cat features/eraser-flick/*/*.ts* features/desk-*/*.ts features/desk-*/*/*.ts* > /tmp/desk-font.txt 2>/dev/null
pyftsubset "$1" --text-file=/tmp/desk-font.txt --unicodes=U+0020-007E --flavor=woff2 --layout-features='*' --output-file=public/fonts/desk-kuaile.woff2
