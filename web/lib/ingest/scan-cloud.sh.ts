/**
 * Guiones que corren dentro de la máquina aislada (lib/ingest/scan-cloud.ts). Están aparte para poder
 * probarlos tal cual. El archivo se analiza sin privilegios y se borra siempre al terminar.
 */
export const EXIT = { limpio: 10, infectado: 20, sinInstalar: 69 } as const;

const HEAD = String.raw`
set -u
db=/var/lib/clamav
renovado="$db/.renovado"
listo=/var/lib/antivirus-listo
edad() { echo $(( $(date +%s) - $(stat -c %Y "$1" 2>/dev/null || echo 0) )); }
exec 9>/var/lock/antivirus.lock
flock -w 60 9 || exit 75
`;

/**
 * Instala ClamAV y lo marca al terminar, para no dar por buena una instalación a medias. Necesita la red
 * abierta: los repositorios del sistema van por http.
 */
export const INSTALL_SCRIPT = `${HEAD}
[ -e "$listo" ] && exit 0
export DEBIAN_FRONTEND=noninteractive
dpkg --configure -a >/dev/null 2>&1
apt-get update -qq >/dev/null 2>&1
apt-get install -y -qq --no-install-recommends clamav clamav-freshclam >/dev/null 2>&1 || exit 70
touch "$listo"
`;

/**
 * Renueva las firmas una vez al día y analiza "$1". Con firmas de más de 7 días no analiza. Los códigos de
 * salida son propios (EXIT): un fallo cualquiera no se confunde con "infectado" ni con "limpio".
 */
export const SCAN_SCRIPT = `
f="$1"
trap 'rm -f -- "$f"' EXIT
${HEAD}
[ -e "$listo" ] || exit ${EXIT.sinInstalar}
if [ "$(edad "$renovado")" -gt 86400 ]; then
  if timeout 60 freshclam --quiet >/dev/null 2>&1; then touch "$renovado"; fi
fi
[ "$(edad "$renovado")" -lt 604800 ] || exit 74
chown clamav:clamav -- "$f" && chmod 400 -- "$f" || exit 66
out=$(setpriv --reuid=clamav --regid=clamav --clear-groups --no-new-privs \\
  clamscan --no-summary --stdout --max-filesize=200M --max-scansize=800M --max-scantime=90000 -- "$f" 2>/dev/null)
case "$?:$out" in
  0:*": OK") exit ${EXIT.limpio} ;;
  1:*" FOUND") exit ${EXIT.infectado} ;;
esac
exit 70
`;
