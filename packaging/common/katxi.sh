#!/bin/sh
# katxi launcher. Terminal commands do not start the whole of Electron, only its Node.
folder=/opt/katxi

# Inherited from another Electron application (the VS Code terminal, for example), it prevents startup.
unset CHROME_DESKTOP

case "${1-}" in
  play | pause | toggle | stop | next | previous | prev | seek | volume | mute | shuffle | repeat | \
    favorite | status | open | show | mini | quit | help | --help | -h | --version)
    ELECTRON_RUN_AS_NODE=1 exec "$folder/katxi" "$folder/resources/app.asar/out/main/cli.cjs" "$@"
    ;;
esac

exec "$folder/katxi" "$@"
