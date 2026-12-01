#!/usr/bin/env bash
# Builds media-glue.jar from src/ (NSH packages jars, it compiles no Java). Run after changing the Java.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
rm -rf classes && mkdir classes
javac --release 11 -Xlint:-options -classpath "$SDK/platforms/android-35/android.jar" -d classes $(find src -name '*.java')
jar cf media-glue.jar -C classes .
rm -rf classes
echo "built $(pwd)/media-glue.jar"
