_katxi() {
  local actual=${COMP_WORDS[COMP_CWORD]} opciones=
  if ((COMP_CWORD == 1)); then
    opciones='play pause toggle stop next previous seek volume mute shuffle repeat favorite status open show mini quit help --version --demo --hidden'
  else
    case ${COMP_WORDS[1]} in
      shuffle) opciones='on off' ;;
      repeat) opciones='off all one' ;;
      favorite) opciones='on off' ;;
      status) opciones='--json --follow' ;;
    esac
  fi
  mapfile -t COMPREPLY < <(compgen -W "$opciones" -- "$actual")
}
complete -F _katxi katxi
