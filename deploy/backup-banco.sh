#!/usr/bin/env bash
set -euo pipefail
# Copia o banco de produção para data/backups/ e confere a cópia.
# O backup-diario.timer chama isto toda madrugada, e o atualizar.sh antes de
# toda migration. À mão:
#   sudo bash deploy/backup-banco.sh
#
# VACUUM INTO (e não cp): com o serviço no ar, um cp pode pegar o arquivo no
# meio de uma gravação e deixar de fora o que ainda está no -wal.

APP_DIR="$(dirname "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)")"
ENV_FILE="${ENV_FILE:-$APP_DIR/backend/.env.production}"
MANTER=30 # um por dia (backup-diario.timer), mais os de cada atualização

cd "$APP_DIR/backend"
set -a; . "$ENV_FILE"; set +a

ORIGEM="${DATABASE_URL#file:}"
case "$ORIGEM" in
  /* | [A-Za-z]:*) ;;
  *) ORIGEM="$APP_DIR/backend/prisma/$ORIGEM" ;; # Prisma resolve relativo ao schema
esac
[ -s "$ORIGEM" ] || { echo "!! Banco não encontrado: $ORIGEM" >&2; exit 1; }

PASTA="$(dirname "$ORIGEM")/backups"
DESTINO="$PASTA/pdv-$(date +%Y%m%d-%H%M%S).db"
umask 077 # tem telefone e endereço de cliente: só o root lê
mkdir -p "$PASTA"

echo "VACUUM INTO '$DESTINO';" | npx prisma db execute --stdin --schema prisma/schema.prisma >/dev/null

# Backup que ninguém conferiu não é backup
ORIGEM="$ORIGEM" DESTINO="$DESTINO" node -e '
  const { PrismaClient } = require("@prisma/client");
  const abrir = (arq) => new PrismaClient({ datasources: { db: { url: "file:" + arq } } });
  const total = async (db) => Number((await db.$queryRawUnsafe("SELECT COUNT(*) AS n FROM pedidos"))[0].n);
  (async () => {
    const copia = abrir(process.env.DESTINO), original = abrir(process.env.ORIGEM);
    const [{ integrity_check: estado }] = await copia.$queryRawUnsafe("PRAGMA integrity_check");
    const [a, b] = [await total(copia), await total(original)];
    // Com a loja aberta o original pode ganhar pedido depois da cópia; perder, nunca
    if (estado !== "ok" || a > b || b - a > 20) throw new Error(`cópia suspeita (${estado}, ${a} de ${b} pedidos)`);
    console.log(`   ${a} pedidos conferidos na cópia`);
  })().then(() => process.exit(0), (e) => { console.error("!! " + e.message); process.exit(1); });
'
echo "==> Backup do banco: $DESTINO"

# Guarda só os últimos; o nome começa pela data, então a ordem é a do nome
ls -1 "$PASTA"/pdv-????????-??????.db | sort -r | tail -n +$((MANTER + 1)) | while read -r velho; do rm -f -- "$velho"; done
