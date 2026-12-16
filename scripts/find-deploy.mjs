#!/usr/bin/env node
// Nash: find the block at which a contract was deployed (binary search on eth_getCode).
// Needs an RPC that serves historical state (archive).
// Usage: node scripts/find-deploy.mjs --rpc <url> --address <0x..>

const args = Object.fromEntries(
  process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), [])
);
if (!args.rpc || !args.address) {
  console.error('usage: node scripts/find-deploy.mjs --rpc <url> --address <0x..>');
  process.exit(1);
}
const rpc = async (method, params) => {
  for (let attempt = 0; ; attempt++) {
    try {
      const j = await (await fetch(args.rpc, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(15000), // a stalled public RPC must not hang the search
      })).json();
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } catch (e) {
      if (attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
};
const head = Number(await rpc('eth_blockNumber', []));
let lo = 0, hi = head;
while (lo < hi) {
  const mid = Math.floor((lo + hi) / 2);
  const code = await rpc('eth_getCode', [args.address, '0x' + mid.toString(16)]);
  if (code && code !== '0x') hi = mid; else lo = mid + 1;
}
console.log(JSON.stringify({ address: args.address.toLowerCase(), deployBlock: lo, head }));
