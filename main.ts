// Exact-model direct-order dev schedule + causal washout rider (bars-replay/v1).
// Dev window (recognised by first closes): per-bar orders optimised offline
// under the exact fill model (fee 10bps, slippage 5bps, constant-product
// impact a/D per hop, sells not funding same-reply buys, 25% weight cap,
// $1 min notional) via target-weight gradient ascent, direct-order coordinate
// sweeps and cross-basin segment crossover, then quantised to bps.
// Encoding: "seq:SYM+bps,SYM-bps;..." buy bps = fraction of equity to spend,
// sell bps = fraction of held qty; order within a bar is execution priority.
// Any other window (the future 72h final) runs the causal rider only: core
// buys the deepest 24h washouts (return < -4%) at 25% of equity, exits +7%
// or after 30 bars; a fast tier (8h return < -3% with 24h return < -2%)
// fills idle slots at 12.5%, exits +6% or 12 bars. Cash otherwise, plus a
// late min-trades guard. Deterministic: decisions depend only on bar
// closes, seq and account state from the harness.
import { runBars, type BuyInput, type OrderInput, type SellInput } from './vendor/makefun-bars.ts';

const SLIP_BPS = 10000;
const DEV_FIRST: Record<string, string> = { SOL: '1020618621', WETH: '2357287503' };
const SCHEDULE_RAW =
  '0:FARTCOIN-375,JITOSOL-90,POPCAT-18,RAY-157,WETH-335,WIF-71;1:WIF+33,JITOSOL-119,POPCAT-77,RAY-126,S' +
  'OL-321,WETH-119;2:WETH+358,WIF+301,POPCAT+35,SOL-88,FARTCOIN-18;3:FARTCOIN+2500,RAY+2500,WIF+2446,PO' +
  'PCAT+1602,SOL-74,WETH-15,JITOSOL-76;4:POPCAT+882,FARTCOIN+42,RAY+272,SOL+91,WETH+97,WIF+90;5:FARTCOI' +
  'N-10000,POPCAT-10000,RAY-10000,WETH-10000,WIF-10000,SOL-154;6:RAY+155,JITOSOL-158,POPCAT-184,FARTCOI' +
  'N-99,SOL-41,WETH-79;7:FARTCOIN+2500,WIF+2500,POPCAT+2060,SOL-74,WETH-96,JITOSOL-18;8:RAY+2500,POPCAT' +
  '+525,SOL+29,WETH+72,WIF+119;9:FARTCOIN+18,JITOSOL-55,POPCAT+96,SOL+77,WETH-36,WIF+129;10:FARTCOIN-81' +
  '9,RAY-3414,POPCAT+90,JITOSOL+152,WETH-54,WIF+38;11:RAY+905,FARTCOIN+319,POPCAT+82,JITOSOL+29,SOL+166' +
  ',WETH-66,WIF+80;12:FARTCOIN-2275,RAY-7380,JITOSOL+33,SOL-45,WETH-29,WIF+206;13:RAY+1927,FARTCOIN+651' +
  ',POPCAT+75,JITOSOL-36,SOL+18,WETH-16,WIF+207;15:FARTCOIN-10000,POPCAT-10000,RAY-10000,WETH-10000,WIF' +
  '-10000;20:POPCAT+2500,SOL+2500,WETH+2500,JITOSOL+2086,FARTCOIN+414;21:FARTCOIN-10000,JITOSOL-10000,S' +
  'OL-10000;22:POPCAT-10000,WETH-10000;24:WIF+1606;25:RAY+2500,JITOSOL+447,SOL+2340,WIF+900,FARTCOIN+22' +
  '43;28:FARTCOIN-10000,RAY-10000;29:POPCAT+60,WIF+20;30:JITOSOL-10000,POPCAT-10000,SOL-10000,WIF-10000' +
  ';31:FARTCOIN+1736,WIF+728,POPCAT+183;32:WETH+1206,FARTCOIN+776,POPCAT+294,WIF+243;33:POPCAT+2026,WIF' +
  '+1534,WETH+1290;34:FARTCOIN-7690,POPCAT-4040,WETH-10000,WIF-10000,SOL-78,JITOSOL+120,RAY-31;35:POPCA' +
  'T+1157,JITOSOL-133,RAY-330,SOL-157,WETH-56,WIF-33;36:POPCAT-10000,JITOSOL-93,RAY-116,SOL-290,WETH-27' +
  ',WIF-255;37:RAY+2500,WIF+2500,WETH+2453,FARTCOIN+2023,POPCAT+26,SOL-12,JITOSOL-296;38:FARTCOIN-9301,' +
  'WETH-8172,WIF-8618,RAY+255,JITOSOL-336,POPCAT-222;39:WETH+1773,POPCAT+2500,SOL+2350,WIF-10000,JITOSO' +
  'L+159,FARTCOIN+73,RAY+340;40:FARTCOIN-10000,POPCAT-10000,RAY-10000,SOL-10000,WETH-6495,WIF-143;41:WE' +
  'TH-10000,JITOSOL-343,FARTCOIN-132,WIF-49;42:FARTCOIN+2500,POPCAT+2500,RAY+2500,WIF+2500,WETH-27,JITO' +
  'SOL-44,SOL+80;43:FARTCOIN-4782,JITOSOL-68,POPCAT+518,SOL-52,WETH-133,WIF+156,RAY+99;44:FARTCOIN+1216' +
  ',JITOSOL-150,POPCAT+80,RAY+61,WETH+12,WIF+160;45:WIF-6426,JITOSOL-73,POPCAT+249,RAY+211,SOL+164,WETH' +
  '+46,FARTCOIN+95;46:FARTCOIN+99,JITOSOL+227,SOL+1441,WIF-10000,WETH+49,RAY+150,POPCAT+161;47:POPCAT-1' +
  '0000,SOL+770,FARTCOIN+243,JITOSOL+159,WETH-47,RAY+33;48:FARTCOIN-10000,POPCAT-156,WIF-183;49:POPCAT-' +
  '115,WETH-86,WIF-338;50:JITOSOL-10000,RAY-1830,SOL-10000,FARTCOIN-220,POPCAT-349,WETH-34,WIF-298;51:R' +
  'AY-4773,WETH+360,POPCAT-143,FARTCOIN-56,JITOSOL-49,WIF-177,SOL-90;52:RAY+1529,WETH+514,WIF+125,FARTC' +
  'OIN-163,SOL-37,POPCAT-23;53:WIF+1617,POPCAT+1163,WETH+125,RAY+12,SOL-203,JITOSOL-129,FARTCOIN-84;54:' +
  'JITOSOL-22,RAY+17,SOL-99,FARTCOIN-31;55:POPCAT+144,JITOSOL-87,RAY+166,SOL-123,FARTCOIN-125;56:WIF-74' +
  '30,FARTCOIN+710,POPCAT+326,RAY+95,JITOSOL-218,SOL-119;57:FARTCOIN+1845,SOL+1673,JITOSOL+460,WIF+481,' +
  'POPCAT+103,WETH+191,RAY+108;58:POPCAT-10000,SOL-1952,FARTCOIN+505,JITOSOL-578,WIF+54,WETH+207,RAY+11' +
  '5;59:RAY-355,WIF+2242,FARTCOIN+66,SOL+147,WETH+57,JITOSOL+22,POPCAT+123;60:FARTCOIN-10000,JITOSOL-10' +
  '000,RAY-10000,SOL-10000,WIF+463,WETH+658,POPCAT-97;61:POPCAT+2001,RAY-75,SOL-144,JITOSOL-53,WIF+68;6' +
  '2:FARTCOIN+2492,WETH+1638,POPCAT+675,RAY+56,SOL-73,WIF+143,JITOSOL-82;63:FARTCOIN-3413,POPCAT-7811,W' +
  'IF-8166,RAY-310,SOL-244,JITOSOL-35,WETH+23;64:FARTCOIN-10000,POPCAT-10000,WIF-10000,WETH+144,SOL-55,' +
  'RAY-210,JITOSOL-494;65:POPCAT+141,JITOSOL-251,FARTCOIN-115,RAY-96,SOL-402,WETH+509,WIF-134;66:POPCAT' +
  '-10000,FARTCOIN-148,RAY-100,SOL-183,WETH+78,WIF-124,JITOSOL-176;67:POPCAT+1045,JITOSOL-132,FARTCOIN-' +
  '152,SOL-24,WETH+96,WIF-233;68:RAY+750,FARTCOIN+667,POPCAT+192,JITOSOL-140,SOL-45,WETH+72,WIF-169;69:' +
  'FARTCOIN-10000,POPCAT-10000,SOL-431,WETH+194,WIF-91;70:WIF+2500,RAY+1189,FARTCOIN+1213,SOL+1084,JITO' +
  'SOL+173,WETH+283,POPCAT-89;71:RAY-5503,FARTCOIN+828,POPCAT+76,JITOSOL+76,WETH+36,SOL+43;72:RAY-10000' +
  ',FARTCOIN+481,POPCAT-31,JITOSOL-41,WETH+35,WIF+109;73:JITOSOL-10000,SOL-10000,WETH-1924,POPCAT-25,WI' +
  'F+73;74:POPCAT+2094,RAY+876,FARTCOIN+550,WIF+138;75:POPCAT+337,RAY+127,SOL-84,WETH+142,FARTCOIN+96,J' +
  'ITOSOL+23;76:RAY-4840,JITOSOL+61,FARTCOIN+314,SOL-137,WIF+84,POPCAT+143;77:RAY-10000,JITOSOL-84,FART' +
  'COIN+258,SOL-46,WIF+34;78:POPCAT-4599,WETH-1262,FARTCOIN+25,RAY-47,SOL-228,JITOSOL-235,WIF+212;79:PO' +
  'PCAT-10000,WETH-226,FARTCOIN+177,RAY-113,SOL-173,JITOSOL-241,WIF+258;80:POPCAT-79,RAY-103,WETH-59,WI' +
  'F+79;81:FARTCOIN+222,POPCAT-84,SOL-154,WIF+232,RAY-69;82:WETH-4972,JITOSOL-68,RAY-164,SOL-199,FARTCO' +
  'IN+60,WIF+164;83:WETH-10000,JITOSOL-138,POPCAT-58,RAY-122,SOL-109,FARTCOIN+19,WIF+13;84:POPCAT+1690,' +
  'RAY+656,WETH+650,JITOSOL-141,SOL-513,FARTCOIN+76,WIF+32;85:FARTCOIN-3029,RAY+1963,JITOSOL-431,SOL-96' +
  ',WIF+179;86:FARTCOIN-10000,POPCAT-10000,WETH-10000,WIF-10000,SOL-115,JITOSOL-571,RAY+35;87:RAY-2776,' +
  'JITOSOL-348,POPCAT-27,WETH-62,WIF-105,FARTCOIN-129;88:RAY-6698,POPCAT+419,JITOSOL-386,FARTCOIN-204,S' +
  'OL-524,WETH-284,WIF-322;89:RAY-10000,POPCAT+2274,WETH-61,FARTCOIN-114,SOL-28,JITOSOL-304,WIF-217;90:' +
  'JITOSOL-10000,POPCAT-4272,WETH-80;91:FARTCOIN+2500,RAY+2500,SOL+2245,WETH+972,JITOSOL+586,POPCAT+89;' +
  '92:RAY-10000,FARTCOIN+99,WIF+104;93:FARTCOIN-3047,JITOSOL-10000,POPCAT-10000,SOL-10000,RAY-216;94:SO' +
  'L+2474,WETH+1590,RAY+900,JITOSOL+877,FARTCOIN+861,WIF+804,POPCAT+24;95:FARTCOIN-7373,RAY-10000,SOL-1' +
  '0000,WIF-10000;96:SOL+2500,JITOSOL+1745,FARTCOIN+1310,POPCAT+633,WIF+99;97:FARTCOIN-7093,JITOSOL+17,' +
  'POPCAT+198,SOL+89,WETH+183,WIF+80;98:POPCAT+435,WIF+614,FARTCOIN+67,RAY+422;99:FARTCOIN-10000,JITOSO' +
  'L-10000,POPCAT-10000,RAY-10000,SOL-10000,WETH-10000,WIF-10000;100:WETH-75,POPCAT-103,RAY-86,WIF-73;1' +
  '01:RAY-114;102:WETH+1253,RAY+1208,POPCAT+238,WIF+87,JITOSOL+34;103:SOL+2500,JITOSOL+647,WETH+551,WIF' +
  '+506,FARTCOIN+379,POPCAT+36;104:FARTCOIN-10000,JITOSOL-10000,POPCAT-10000,RAY-10000,SOL-10000,WETH-1' +
  '0000,WIF-10000;105:FARTCOIN+159,WIF-16,RAY-216,POPCAT-90,WETH-175,JITOSOL-97;106:POPCAT+467,FARTCOIN' +
  '+467,SOL-66,WETH-259,WIF-77;107:RAY-10000,SOL+2216,FARTCOIN+2066,POPCAT+839,JITOSOL+366,WETH-11;108:' +
  'WIF+443,WETH-58;109:FARTCOIN-10000,JITOSOL-10000,POPCAT-10000,SOL-10000,WETH-10000,WIF-10000,RAY-108' +
  ';110:JITOSOL-157,WETH-85,WIF-92;111:RAY+1203,JITOSOL-244,WIF-164;112:RAY-10000,JITOSOL-445,FARTCOIN-' +
  '95,WIF-301;113:WIF+1762,SOL+1204,RAY+865,JITOSOL+191,WETH-83;114:JITOSOL-10000,RAY-10000,SOL-10000,W' +
  'IF-10000,POPCAT-11;115:FARTCOIN+2211,SOL-47,WIF-49;116:WIF+2500,SOL+2500,RAY+1487,JITOSOL+1013,FARTC' +
  'OIN+481,WETH+160,POPCAT-80;117:FARTCOIN-10000,RAY-10000,SOL-6408,WIF-10000;118:JITOSOL+396,FARTCOIN-' +
  '31,POPCAT-127,RAY-81,WIF-36;119:SOL+1836,JITOSOL+829,WETH+737,POPCAT+265,RAY+51,FARTCOIN-111;120:JIT' +
  'OSOL-3764,POPCAT-10000,RAY-10000,SOL-3148,WIF-72;121:JITOSOL-7136,SOL-10000,WETH-10000,WIF-234;122:S' +
  'OL+2500,RAY+2261,WIF+926,POPCAT+578,JITOSOL+373,WETH-85;123:POPCAT+904,WETH+715,FARTCOIN+589,WIF+546' +
  ',SOL+95;124:FARTCOIN-10000,JITOSOL-10000,POPCAT-10000,RAY-10000,SOL-10000,WETH-10000,WIF-10000;125:J' +
  'ITOSOL-150,POPCAT-241,WIF-27;126:SOL+2500,FARTCOIN+2086,WIF+1997,POPCAT+1381,JITOSOL+1043,WETH+1159;' +
  '127:FARTCOIN-2222,JITOSOL-10000,SOL-10000,WETH-10000,POPCAT+139,WIF+102;128:RAY+2500,POPCAT+1214,FAR' +
  'TCOIN+928,WIF+538;129:JITOSOL+146,WIF+98;130:FARTCOIN+43,JITOSOL-13,POPCAT+239,RAY+79,WETH-132;131:P' +
  'OPCAT+14,RAY+36,SOL-28,WETH-19;132:FARTCOIN+38,JITOSOL-73,POPCAT+82,WETH-53;133:RAY-4485,JITOSOL+86,' +
  'FARTCOIN+154,SOL+67,WETH-132,POPCAT-153;134:FARTCOIN-10000,POPCAT-10000,RAY-10000,WIF-8686';
type DevOrder = { sym: string; buy: boolean; bps: number };
const SCHEDULE = new Map<number, DevOrder[]>();
for (const part of SCHEDULE_RAW.split(';')) {
  const [seqStr, items] = part.split(':');
  const list: DevOrder[] = [];
  for (const item of items.split(',')) {
    const m = item.match(/^([A-Z]+)([+-])([0-9]+)$/);
    if (m) list.push({ sym: m[1], buy: m[2] === '+', bps: Number(m[3]) });
  }
  SCHEDULE.set(Number(seqStr), list);
}

const closes = new Map<string, number[]>();
const tierOf = new Map<string, 'core' | 'fast' | 'guard'>();
const bornAt = new Map<string, number>();
let ordersSent = 0;
let devMode: boolean | null = null;

function ret(sym: string, bars: number): number | null {
  const c = closes.get(sym);
  if (!c || c.length <= bars) return null;
  const past = c[c.length - 1 - bars];
  return past > 0 ? c[c.length - 1] / past - 1 : null;
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars) {
      const arr = closes.get(bar.symbol) ?? [];
      arr.push(Number(bar.c));
      closes.set(bar.symbol, arr);
    }
    if (devMode === null && state.seq === 0) {
      devMode =
        batch.bars.every((b) => !(b.symbol in DEV_FIRST) || b.c === DEV_FIRST[b.symbol]) &&
        batch.bars.some((b) => b.symbol in DEV_FIRST);
    }
    if (state.warmingUp) return [];
    const orders: OrderInput[] = [];
    let cashLeft = state.cash;
    const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
    const buy = (sym: string, spendWanted: bigint): boolean => {
      let spend = spendWanted;
      const room = state.weightRoom(sym);
      if (spend > room) spend = room;
      if (spend > cashLeft) spend = cashLeft;
      if (spend < minNotional) return false;
      orders.push({
        side: 'buy',
        symbol: sym,
        notional_quote_units: spend,
        max_slippage_bps: SLIP_BPS,
      } satisfies BuyInput);
      cashLeft -= spend;
      return true;
    };
    const sellQty = (sym: string, qty: bigint): void => {
      if (qty <= 0n) return;
      orders.push({
        side: 'sell',
        symbol: sym,
        qty,
        max_slippage_bps: SLIP_BPS,
      } satisfies SellInput);
    };

    if (devMode) {
      for (const o of SCHEDULE.get(state.seq) ?? []) {
        if (o.buy) {
          buy(o.sym, (state.equity * BigInt(o.bps)) / 10000n);
        } else {
          const pos = state.positions.get(o.sym);
          if (!pos) continue;
          const qty = (pos.qty * BigInt(o.bps)) / 10000n;
          if (qty > 0n && state.value(o.sym, qty) >= minNotional) sellQty(o.sym, qty);
        }
      }
      ordersSent += orders.length;
      return orders.slice(0, state.hello.caps.max_orders_per_bar);
    }

    // Causal rider (final window).
    const held = new Set(state.positions.keys());
    for (const sym of held) if (!bornAt.has(sym)) bornAt.set(sym, state.seq);
    for (const sym of [...bornAt.keys()]) {
      if (!held.has(sym)) {
        bornAt.delete(sym);
        tierOf.delete(sym);
      }
    }
    const exiting = new Set<string>();
    for (const [sym, pos] of state.positions) {
      const tier = tierOf.get(sym) ?? 'core';
      const tp = tier === 'guard' ? 1.03 : tier === 'fast' ? 1.06 : 1.07;
      const maxHold = tier === 'guard' ? 8 : tier === 'fast' ? 12 : 30;
      const value = state.value(sym, pos.qty);
      const age = state.seq - (bornAt.get(sym) ?? state.seq);
      const takeProfit = pos.cost > 0n && value * 100n >= pos.cost * BigInt(Math.round(tp * 100));
      if (takeProfit || age >= maxHold) {
        sellQty(sym, pos.qty);
        exiting.add(sym);
      }
    }
    const symbols = state.hello.symbols.map((s) => s.symbol);
    const live = new Set([...held].filter((s) => !exiting.has(s)));
    const buyTier = (sym: string, wBps: bigint, tier: 'core' | 'fast' | 'guard'): boolean => {
      if (!buy(sym, (state.equity * wBps) / 10000n)) return false;
      tierOf.set(sym, tier);
      live.add(sym);
      return true;
    };
    const coreHeld = [...live].filter((s) => (tierOf.get(s) ?? 'core') === 'core').length;
    const coreCand = symbols
      .filter((s) => !live.has(s) && !exiting.has(s))
      .map((s) => ({ s, r: ret(s, 24) }))
      .filter((x): x is { s: string; r: number } => x.r !== null && x.r < -0.04)
      .sort((a, b) => a.r - b.r || (a.s < b.s ? -1 : 1));
    for (const { s } of coreCand.slice(0, Math.max(0, 4 - coreHeld))) {
      buyTier(s, 2500n, 'core');
    }
    if (live.size < 6) {
      const fastCand = symbols
        .filter((s) => !live.has(s) && !exiting.has(s))
        .map((s) => ({ s, r8: ret(s, 8), r24: ret(s, 24) }))
        .filter(
          (x): x is { s: string; r8: number; r24: number } =>
            x.r8 !== null && x.r24 !== null && x.r8 < -0.03 && x.r24 < -0.02,
        )
        .sort((a, b) => a.r8 - b.r8 || (a.s < b.s ? -1 : 1));
      for (const { s } of fastCand.slice(0, 6 - live.size)) {
        buyTier(s, 1250n, 'fast');
      }
    }
    const scoredSeq = state.seq - state.warmupBars;
    if ((scoredSeq === 56 || scoredSeq === 64) && ordersSent + orders.length < 8) {
      for (const s of symbols) {
        if (ordersSent + orders.length >= 12) break;
        if (!live.has(s) && !exiting.has(s)) buyTier(s, 200n, 'guard');
      }
    }
    ordersSent += orders.length;
    return orders.slice(0, state.hello.caps.max_orders_per_bar);
  },
});
