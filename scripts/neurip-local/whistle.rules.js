// LOCAL ONLY. whistle rules for the real-address mode (README, "Through whistle"): every page of www.neu.rip and
// <handle>.neu.rip (and .insta.gent) is served by the local live stack (start-live.sh on 8799), with the real host in
// x-local-host, so the browser stays on the real address and sends its own cookies. Load it into a globally installed
// whistle: w2 add scripts/neurip-local/whistle.rules.js --force (LIVE_PORT=<port> when start-live.sh runs elsewhere).
// The first line opens HTTPS for these hosts only (whistle reads no other site's traffic); the second sends them here.
const port = process.env.LIVE_PORT || 8799;
module.exports = {
  name: 'neurip-local',
  rules: `
enable://capture neu.rip **.neu.rip insta.gent **.insta.gent
/^https:\\/\\/((?:[a-z0-9-]{2,30}\\.)?(?:neu\\.rip|insta\\.gent))\\/(.*)$/ http://127.0.0.1:${port}/$2 reqHeaders://(x-local-host=$1)
`,
};
