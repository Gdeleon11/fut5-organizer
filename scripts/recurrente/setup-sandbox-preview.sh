#!/usr/bin/env bash
# F5 Manager — wire the Recurrente SANDBOX to the Vercel Preview (Staging).
#
# Run by the OWNER. Secrets travel file → CLI through pipes and are never
# printed, written to the repo or passed as command-line arguments to Vercel.
#
#   1. Checks the `sandbox` CLI profile is an sk_test_ key that reaches
#      environment "sandbox" (GET /api/test).
#   2. Registers the Sandbox webhook at the stable Preview alias, with the
#      project's Vercel automation-bypass (Preview is protected).
#   3. Stores RECURRENTE_SECRET_KEY, RECURRENTE_WEBHOOK_SECRET and
#      RECURRENTE_ENV=test in Vercel **Preview** only (never Production).
set -euo pipefail

ALIAS_HOST="${ALIAS_HOST:-fut5-revenue-sandbox.vercel.app}"
PROJECT="${PROJECT:-fut5-organizer}"
CREDS="$HOME/.recurrente/credentials.json"

py() { python3 -I -c "$1"; }

KEY="$(py "import json;print(json.load(open('$CREDS'))['profiles']['sandbox']['secret_key'])")"
case "$KEY" in sk_test_*) ;; *) echo "ABORT: el perfil 'sandbox' no es una llave sk_test_." >&2; exit 1 ;; esac

ENVIRONMENT="$(recurrente whoami --sandbox --compact | py "import json,sys;print(json.load(sys.stdin)['account']['environment'])")"
[ "$ENVIRONMENT" = "sandbox" ] || { echo "ABORT: /api/test devolvió environment=$ENVIRONMENT" >&2; exit 1; }
echo "✓ Llave TEST verificada (environment=sandbox)"

BYPASS="$(vercel api "/v9/projects/$PROJECT" 2>/dev/null | py "
import json,sys
pb=json.load(sys.stdin).get('protectionBypass') or {}
print(next(k for k,v in pb.items() if v.get('scope')=='automation-bypass'))")"

WEBHOOK_URL="https://$ALIAS_HOST/api/subscriptions/webhook?x-vercel-protection-bypass=$BYPASS"
WHSEC="$(recurrente webhook-endpoints create --sandbox --url "$WEBHOOK_URL" \
  --description "F5 Manager Preview (Staging) sandbox" --compact | py "
import json,sys
d=json.load(sys.stdin)
if not d.get('ok'): sys.exit('ABORT: Recurrente rechazó el webhook: '+json.dumps(d.get('error')))
b=d.get('data') or d.get('body') or {}
s=b.get('signingSecret') or b.get('signing_secret') or b.get('secret') or ''
if not s.startswith('whsec_'): sys.exit('ABORT: respuesta sin signingSecret')
print(s)")"
echo "✓ Webhook Sandbox registrado en https://$ALIAS_HOST/api/subscriptions/webhook"

for NAME in RECURRENTE_SECRET_KEY RECURRENTE_WEBHOOK_SECRET RECURRENTE_ENV; do
  vercel env rm "$NAME" preview --yes >/dev/null 2>&1 || true
done
printf %s "$KEY"   | vercel env add RECURRENTE_SECRET_KEY preview --sensitive >/dev/null
printf %s "$WHSEC" | vercel env add RECURRENTE_WEBHOOK_SECRET preview --sensitive >/dev/null
printf %s "test"   | vercel env add RECURRENTE_ENV preview >/dev/null
unset KEY WHSEC BYPASS
echo "✓ Variables RECURRENTE_* guardadas en Vercel Preview (Production no se tocó)"
