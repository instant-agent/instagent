#!/bin/zsh
# Deploy imsg-bridge → https://imsg-bridge.<your-subdomain>.workers.dev
# Usage:  LOOP_API_KEY=xxxx ./deploy.sh        (first time: sets secrets too)
#         ./deploy.sh                          (code-only redeploy)
set -e
cd "${0:A:h}"
C=~/Library/Preferences/.wrangler/config/default.toml
# wrangler won't self-refresh OAuth in non-interactive shells → refresh it here
RT=$(grep '^refresh_token' $C | cut -d'"' -f2)
R=$(curl -s -m 20 -X POST https://dash.cloudflare.com/oauth2/token -d grant_type=refresh_token -d "refresh_token=$RT" -d client_id=54d11594-84e4-41aa-b438-e81b8fa78ee7)
python3 - "$R" <<'PY'
import json,sys,re,datetime,os
r=json.loads(sys.argv[1]); p=os.path.expanduser('~/Library/Preferences/.wrangler/config/default.toml')
if 'access_token' not in r: sys.exit('token refresh failed — run `npx wrangler login` in a normal terminal')
s=open(p).read()
exp=(datetime.datetime.now(datetime.UTC)+datetime.timedelta(seconds=r.get('expires_in',3600))).strftime('%Y-%m-%dT%H:%M:%S.000Z')
s=re.sub(r'^oauth_token = ".*"$',f'oauth_token = "{r["access_token"]}"',s,flags=re.M)
if r.get('refresh_token'): s=re.sub(r'^refresh_token = ".*"$',f'refresh_token = "{r["refresh_token"]}"',s,flags=re.M)
s=re.sub(r'^expiration_time = ".*"$',f'expiration_time = "{exp}"',s,flags=re.M)
open(p,'w').write(s)
PY
export CLOUDFLARE_API_TOKEN=$(grep '^oauth_token' $C | cut -d'"' -f2)
export CLOUDFLARE_ACCOUNT_ID=9703892dd87aa43afd6c5ee96cf21c44

npx -y wrangler@4 deploy

if [[ -n "$LOOP_API_KEY" ]]; then
  echo -n "$LOOP_API_KEY" | npx -y wrangler@4 secret put LOOP_API_KEY
  WS=$(openssl rand -hex 16)
  echo -n "$WS" | npx -y wrangler@4 secret put WEBHOOK_SECRET
  echo
  echo "LoopMessage dashboard → Webhooks:"
  echo "  URL:    https://imsg-bridge.<subdomain>.workers.dev/loop   (see deploy output above)"
  echo "  Header: x-bridge-secret: $WS"
fi
