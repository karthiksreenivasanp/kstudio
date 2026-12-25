#!/bin/sh
# Use a disposable directory so Wrangler does not write into the app or a project.
set -eu
umask 077
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cp worker.mjs wrangler.jsonc "$tmp/"
cd "$tmp"
export WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true
if [ "${1:-}" != --native ]; then
  echo 'Use an account on Workers Free. This creates kstudio-clock or replaces an existing Worker of that name and rotates its key.'
  printf 'Continue with deployment? [y/N] '
  read -r answer
  case "$answer" in y|Y) ;; *) exit 0 ;; esac
fi
unset KSTUDIO_KEY
node -e "console.log(JSON.stringify({KSTUDIO_KEY:require('node:crypto').randomBytes(32).toString('hex')}))" >key.json
npx --yes wrangler@4.177.0 login >&2
npx --yes wrangler@4.177.0 deploy --secrets-file key.json >deploy.log 2>&1 || { cat deploy.log >&2; exit 1; }
host=$(grep -Eo 'kstudio-clock[.][a-z0-9-]+[.]workers[.]dev' deploy.log |head -1)
if [ -z "$host" ]; then echo 'Enable workers.dev and retry setup.' >&2; exit 1;fi
code(){ node -e "process.stdout.write(process.argv[1]+'#'+require('./key.json').KSTUDIO_KEY)" "$host"; }
if [ "${1:-}" = --native ]; then
  code
else
  code | /usr/bin/pbcopy
  echo 'Setup code copied. Paste it into Settings → Cloud → Enter code, save, then clear your clipboard.'
fi
