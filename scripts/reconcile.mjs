#!/usr/bin/env node
// Nash: supply reconciliation for one ERC-20 on one chain.
// Sums every mint (Transfer from 0x0) and burn (Transfer to 0x0) up to a pinned block,
// then compares mints - burns with totalSupply() read at that same block.
// No API keys and no dependencies: only standard JSON-RPC (eth_call, eth_getLogs, eth_blockNumber).
//
// Usage:
//   node scripts/reconcile.mjs --rpc <url> --token <0x..> [--from <block>] [--to <block>] [--chunk <blocks>]
//                              [--concurrency <windows in parallel, default 4>] [--timeout <ms per request, default 10000>]
// Notes:
//   --from should be at or before the token's deployment block (the first mint).
//   --to defaults to the latest block minus 5. Both sides are read at this same block.
//   Lower --chunk if the RPC caps eth_getLogs ranges.

const args = Object.fromEntries(
  process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), [])
);
if (!args.rpc || !args.token) {
  console.error('usage: node scripts/reconcile.mjs --rpc <url> --token <0x..> [--from N] [--to N] [--chunk N]');
  process.exit(1);
}
const RPC = args.rpc;
const TOKEN = args.token.toLowerCase();
const CHUNK = Number(args.chunk || 10000);
const CONCURRENCY = Number(args.concurrency || 4);
const TIMEOUT_MS = Number(args.timeout || 10000);
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ZERO = '0x' + '0'.repeat(64);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (n) => '0x' + n.toString(16);

let id = 0;
async function rpc(method, params) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(RPC, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
        signal: AbortSignal.timeout(TIMEOUT_MS), // a stalled public RPC must not hang the run
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } catch (e) {
      if (attempt === 5) throw e;
      await sleep(1000 * (attempt + 1));
    }
  }
}

async function call(data, block) {
  return rpc('eth_call', [{ to: TOKEN, data }, hex(block)]);
}

// Fetch logs for one window; split the window in half if the RPC refuses it (too many results or range too wide).
async function logs(from, to, topics) {
  try {
    return await rpc('eth_getLogs', [{ address: TOKEN, topics, fromBlock: hex(from), toBlock: hex(to) }]);
  } catch (e) {
    if (to === from) throw e;
    const mid = Math.floor((from + to) / 2);
    return [...(await logs(from, mid, topics)), ...(await logs(mid + 1, to, topics))];
  }
}

const head = Number(await rpc('eth_blockNumber', []));
const TO = args.to ? Number(args.to) : head - 5;
const FROM = Number(args.from || 0);

const decimals = Number(BigInt(await call('0x313ce567', TO)));
const symbolRaw = await call('0x95d89b41', TO).catch(() => null);
let symbol = '?';
try {
  if (symbolRaw.length === 66) {
    // bytes32 symbol (older tokens)
    symbol = Buffer.from(symbolRaw.slice(2), 'hex').toString().replace(/\0+$/, '');
  } else {
    // ABI string: offset (32 bytes) + length (32 bytes) + data
    const len = Number(BigInt('0x' + symbolRaw.slice(66, 130)));
    symbol = Buffer.from(symbolRaw.slice(130, 130 + len * 2), 'hex').toString();
  }
} catch {}
const supply = BigInt(await call('0x18160ddd', TO));

let minted = 0n, burned = 0n, nMint = 0, nBurn = 0;
const windows = [];
for (let a = FROM; a <= TO; a += CHUNK) windows.push([a, Math.min(TO, a + CHUNK - 1)]);
let next = 0, done = 0;
// A few windows in parallel, so one slow response doesn't stall the whole scan. Sums don't depend on order.
async function worker() {
  while (next < windows.length) {
    const [a, b] = windows[next++];
    const [m, x] = await Promise.all([logs(a, b, [TRANSFER, ZERO]), logs(a, b, [TRANSFER, null, ZERO])]);
    for (const l of m) { minted += BigInt(l.data); nMint++; }
    for (const l of x) { burned += BigInt(l.data); nBurn++; }
    process.stderr.write(`\rscanned ${++done} / ${windows.length} windows`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
process.stderr.write('\n');

const fmt = (x) => {
  const neg = x < 0n; const v = neg ? -x : x; const d = 10n ** BigInt(decimals);
  const frac = (v % d).toString().padStart(decimals, '0').slice(0, 6);
  return (neg ? '-' : '') + (v / d).toLocaleString('en-US') + (decimals ? '.' + frac : '');
};
const net = minted - burned;
const result = {
  token: TOKEN, symbol, block: TO, fromBlock: FROM,
  mints: nMint, minted: fmt(minted), burns: nBurn, burned: fmt(burned),
  mintsMinusBurns: fmt(net), totalSupply: fmt(supply), difference: fmt(supply - net),
  verdict: supply === net ? 'MATCH' : 'DIFF',
};
console.log(JSON.stringify(result, null, 2));
process.exit(supply === net ? 0 : 2);
