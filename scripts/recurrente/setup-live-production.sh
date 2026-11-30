#!/usr/bin/env bash
# F5 Manager — wire Recurrente LIVE to Vercel PRODUCTION (f5manager.lat).
#
# Run by the OWNER only. Secrets travel file → CLI through pipes and are never
# printed or written to the repo. Creates NO charges and moves NO money.
#
#   EXPECTED_ACCOUNT=ac_xxxxxxxx PROFILE=f5-live scripts/recurrente/setup-live-production.sh
#
#   1. The CLI profile must be an sk_live_ key that reaches environment "live"
#      for EXPECTED_ACCOUNT (the authorized business account). The old personal
#      account is refused.
#   2. Registers the LIVE webhook at https://f5manager.lat/api/subscriptions/webhook
#      (official POST /api/webhook_endpoints).
#   3. Stores RECURRENTE_SECRET_KEY, RECURRENTE_WEBHOOK_SECRET (sensitive) and
#      RECURRENTE_ENV=live in Vercel **Production** only.
set -euo pipefail

PROFILE="${PROFILE:-f5-live}"
EXPECTED_ACCOUNT="${EXPECTED_ACCOUNT:?Set EXPECTED_ACCOUNT=ac_… (cuenta comercial autorizada)}"
REFUSED_ACCOUNTS="ac_kc8x2iqr" # cuenta personal anterior
WEBHOOK_URL="https://f5manager.lat/api/subscriptions/webhook"
CREDS="$HOME/.recurrente/credentials.json"
py() { python3 -I -c "$1"; }

case " $REFUSED_ACCOUNTS " in *" $EXPECTED_ACCOUNT "*) echo "ABORT: $EXPECTED_ACCOUNT es la cuenta personal anterior." >&2; exit 1 ;; esac

KEY="$(py "import json;print(json.load(open('$CREDS'))['profiles']['$PROFILE']['secret_key'])")"
case "$KEY" in sk_live_*) ;; *) echo "ABORT: el perfil '$PROFILE' no es una llave sk_live_." >&2; exit 1 ;; esac

read -r ENVIRONMENT ACCOUNT < <(recurrente whoami --profile "$PROFILE" --compact | py "
import json,sys;a=json.load(sys.stdin)['account'];print(a['environment'],a['account_id'])")
[ "$ENVIRONMENT" = "live" ] || { echo "ABORT: environment=$ENVIRONMENT" >&2; exit 1; }
[ "$ACCOUNT" = "$EXPECTED_ACCOUNT" ] || { echo "ABORT: la llave pertenece a $ACCOUNT, no a $EXPECTED_ACCOUNT" >&2; exit 1; }
echo "✓ Llave LIVE verificada (cuenta $ACCOUNT)"

for OLD in $(recurrente webhook-endpoints list --profile "$PROFILE" --compact | py "
import json,sys
d=json.load(sys.stdin); b=d.get('data') or []
items=b if isinstance(b,list) else b.get('data',[])
print(' '.join(e['id'] for e in items if (e.get('url') or '').split('?')[0]=='$WEBHOOK_URL'))"); do
  recurrente webhook-endpoints delete --profile "$PROFILE" --id "$OLD" --compact >/dev/null
  echo "✓ Webhook LIVE anterior eliminado ($OLD)"
done

WHSEC="$(recurrente webhook-endpoints create --profile "$PROFILE" --url "$WEBHOOK_URL" \
  --description "F5 Manager Production" --compact | py "
import json,sys
d=json.load(sys.stdin)
if not d.get('ok'): sys.exit('ABORT: Recurrente rechazó el webhook: '+json.dumps(d.get('error')))
b=d.get('data') or {}
s=b.get('signingSecret') or b.get('signing_secret') or b.get('secret') or ''
if not s.startswith('whsec_'): sys.exit('ABORT: respuesta sin signingSecret')
print(s)")"
echo "✓ Webhook LIVE registrado en $WEBHOOK_URL"

VA=(--non-interactive --yes --force)
printf %s "$KEY"   | vercel env add RECURRENTE_SECRET_KEY production --sensitive "${VA[@]}" >/dev/null
printf %s "$WHSEC" | vercel env add RECURRENTE_WEBHOOK_SECRET production --sensitive "${VA[@]}" >/dev/null
printf %s "live"   | vercel env add RECURRENTE_ENV production "${VA[@]}" >/dev/null
unset KEY WHSEC
N="$(vercel env ls production 2>/dev/null | grep -cE '^ +RECURRENTE_(SECRET_KEY|WEBHOOK_SECRET|ENV) ' || true)"
[ "$N" = "3" ] || { echo "ABORT: Vercel Production tiene $N/3 variables RECURRENTE_*" >&2; exit 1; }
echo "✓ Variables RECURRENTE_* guardadas en Vercel Production"
