#!/usr/bin/env bash
# Genera web/.env.local a partir del Supabase local en marcha (`npm run db -- start`).
# No sobrescribe un .env.local existente. Ejecuta desde web/: ./scripts/env-local.sh
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -e .env.local ]; then echo ".env.local ya existe; bórralo si quieres regenerarlo." >&2; exit 1; fi
umask 077
{
  npx supabase status -o env \
    --override-name api.url=NEXT_PUBLIC_SUPABASE_URL \
    --override-name auth.publishable_key=NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY \
    --override-name auth.secret_key=SUPABASE_SECRET_KEY \
    | grep -E '^(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|SUPABASE_SECRET_KEY)='
  echo "SITE_URL=http://127.0.0.1:3000"
  echo "LOGIN_THROTTLE_SECRET=$(openssl rand -hex 32)"
  echo "ANTHROPIC_API_KEY="
} > .env.local
echo "Listo: web/.env.local (añade ANTHROPIC_API_KEY cuando haga falta la IA)."
