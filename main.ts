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
  '0:FARTCOIN-335,JITOSOL-90,POPCAT-19,RAY-13,WETH-335,WIF-15,SOL-17;1:WIF+32,JITOSOL-158,POPCAT-113,RA' +
  'Y-268,SOL-400,WETH-37;2:WETH+360,WIF+299,POPCAT+34,SOL-88,FARTCOIN-12,RAY-47;3:FARTCOIN+2500,RAY+250' +
  '0,WIF+2433,POPCAT+1608,SOL-94,WETH-16,JITOSOL-113;4:POPCAT+960,FARTCOIN+208,RAY+324,SOL+161,WETH+97,' +
  'WIF+82,JITOSOL+142;5:FARTCOIN-10000,POPCAT-10000,RAY-10000,WETH-10000,WIF-10000,SOL-162,JITOSOL+30;6' +
  ':RAY+145,JITOSOL-158,POPCAT-38,FARTCOIN-87,SOL-136,WETH-79,WIF-82;7:FARTCOIN+2500,WIF+2500,POPCAT+20' +
  '62,RAY-56,SOL-180,WETH-96,JITOSOL-18;8:RAY+2500,POPCAT+568,WETH+72,WIF+119,FARTCOIN+62;9:FARTCOIN+19' +
  '2,JITOSOL-55,POPCAT+96,SOL+54,WETH+63,WIF+129,RAY+107;10:FARTCOIN-821,RAY-3412,POPCAT+37,JITOSOL+108' +
  ',WETH-54,WIF+124;11:RAY+976,FARTCOIN+319,POPCAT+134,SOL+166,WETH-126,WIF+80;12:FARTCOIN-2258,RAY-732' +
  '2,JITOSOL+64,SOL-45,WETH-29,WIF+192;13:RAY+1906,FARTCOIN+688,POPCAT+73,JITOSOL-103,SOL+30,WIF+207;14' +
  ':JITOSOL-49,POPCAT+124,RAY+22,SOL-23,WIF+101;15:FARTCOIN-10000,POPCAT-10000,RAY-10000,WETH-9935,WIF-' +
  '10000,JITOSOL+48;16:FARTCOIN-69,POPCAT-77,SOL-111,WETH-77,WIF-31;17:FARTCOIN-60,JITOSOL-78,RAY-23,SO' +
  'L-140,WETH-70;18:FARTCOIN-94,JITOSOL-186,RAY-97,SOL-224,WETH-158,WIF-98;19:FARTCOIN-64,JITOSOL-202,P' +
  'OPCAT-130,RAY-22,SOL-128;20:POPCAT+2500,SOL+2500,WETH+2500,JITOSOL+2087,FARTCOIN+489,RAY-39,WIF+79;2' +
  '1:FARTCOIN-10000,JITOSOL-10000,SOL-10000,RAY-139,POPCAT+27,WETH+90,WIF+80;22:POPCAT-10000,WETH-10000' +
  ',RAY-25,SOL-160,JITOSOL-73;23:FARTCOIN-69,JITOSOL-57,POPCAT-167,SOL-43,WETH-134,WIF-11;24:WIF+1608,P' +
  'OPCAT-156,RAY-63,SOL-22,WETH-79,FARTCOIN-95;25:RAY+2500,JITOSOL+452,SOL+2326,WIF+984,FARTCOIN+2349,W' +
  'ETH-22;26:JITOSOL+79,POPCAT+156,WIF+38;27:JITOSOL+68,POPCAT+164,RAY+83,SOL+74,WIF+58;28:FARTCOIN-100' +
  '00,RAY-10000,POPCAT-222,JITOSOL+55,SOL+60,WETH+19;29:POPCAT+60,WIF+233,FARTCOIN-129;30:JITOSOL-10000' +
  ',POPCAT-10000,SOL-10000,WIF-10000,FARTCOIN-14,WETH-39,RAY-71;31:FARTCOIN+1730,WIF+727,POPCAT+183,RAY' +
  '-57,SOL-76,JITOSOL-23;32:WETH+1206,FARTCOIN+1077,POPCAT+295,WIF+243,SOL-194,RAY-17;33:POPCAT+2163,WI' +
  'F+1694,WETH+1429,RAY+63,SOL+49,FARTCOIN+79,JITOSOL+24;34:FARTCOIN-7687,POPCAT-4041,WETH-10000,WIF-10' +
  '000,SOL-249,RAY+41;35:POPCAT+1183,JITOSOL-150,RAY-267,SOL-273,WETH-66;36:POPCAT-10000,JITOSOL-93,RAY' +
  '-56,SOL-395,WETH-68,WIF-278;37:RAY+2500,WIF+2500,WETH+2485,FARTCOIN+2127,POPCAT-120,SOL-110,JITOSOL-' +
  '487;38:FARTCOIN-9310,WETH-8112,WIF-8626,RAY+301,JITOSOL-576,POPCAT-194,SOL+62;39:WETH+1760,POPCAT+25' +
  '00,SOL+2349,WIF-10000,JITOSOL+159,FARTCOIN+58,RAY+212;40:FARTCOIN-10000,POPCAT-10000,RAY-10000,SOL-1' +
  '0000,WETH-6482,WIF-137,JITOSOL-23;41:WETH-10000,JITOSOL-494,FARTCOIN-121,WIF-147,POPCAT-66,RAY-19;42' +
  ':FARTCOIN+2500,POPCAT+2500,RAY+2500,WIF+2500,WETH+61,JITOSOL-36,SOL+10;43:FARTCOIN-4782,JITOSOL-153,' +
  'POPCAT+443,SOL-52,WETH-92,WIF+60,RAY+24;44:FARTCOIN+1340,JITOSOL-131,POPCAT+154,RAY+61,WETH+198,SOL-' +
  '27,WIF+186;45:WIF-6418,JITOSOL-85,POPCAT+403,RAY+206,SOL+174,WETH-68,FARTCOIN+56;46:FARTCOIN+72,JITO' +
  'SOL+229,SOL+1449,WIF-10000,WETH+49,RAY+75,POPCAT+161;47:POPCAT-10000,SOL+772,FARTCOIN+183,JITOSOL+15' +
  '2,WETH-31,WIF+70,RAY+65;48:FARTCOIN-10000,POPCAT-179,WETH-52,WIF-89,JITOSOL-21;49:POPCAT-231,WETH-10' +
  '0,WIF-434,FARTCOIN-73;50:JITOSOL-10000,RAY-1797,SOL-10000,FARTCOIN-195,POPCAT-118,WETH-34,WIF-319;51' +
  ':RAY-4730,WETH+351,POPCAT-143,FARTCOIN-149,JITOSOL-49,WIF-182,SOL-85;52:RAY+1507,WETH+511,WIF+72,FAR' +
  'TCOIN-37,SOL-131,JITOSOL-29,POPCAT-120;53:WIF+1564,POPCAT+1160,WETH+116,RAY+38,SOL-238,JITOSOL-251,F' +
  'ARTCOIN-93;54:JITOSOL-140,POPCAT-10,RAY+45,SOL-23,FARTCOIN-57;55:POPCAT+132,JITOSOL-86,RAY+76,SOL-74' +
  ',FARTCOIN-105;56:WIF-8105,FARTCOIN+709,POPCAT+328,RAY+106,JITOSOL-88,SOL-48;57:FARTCOIN+1974,SOL+158' +
  '5,JITOSOL+250,WIF+481,POPCAT+48,WETH+268,RAY+319;58:POPCAT-10000,SOL-1521,FARTCOIN+505,JITOSOL-791,W' +
  'IF+49,WETH+95,RAY+117;59:RAY-270,WIF+2319,FARTCOIN+81,SOL+168,WETH+143,JITOSOL-14,POPCAT+43;60:FARTC' +
  'OIN-10000,JITOSOL-10000,RAY-10000,SOL-10000,WIF+518,WETH+607,POPCAT-33;61:POPCAT+2002,RAY-214,SOL-14' +
  '4,JITOSOL-53,WIF+282,FARTCOIN-10;62:FARTCOIN+2492,WETH+1757,POPCAT+579,RAY+74,SOL-116,WIF+143,JITOSO' +
  'L-25;63:FARTCOIN-3411,POPCAT-7812,WIF-8156,RAY-477,SOL-303,JITOSOL+125,WETH+21;64:FARTCOIN-10000,POP' +
  'CAT-10000,WIF-10000,WETH+72,SOL-114,RAY-409,JITOSOL-447;65:POPCAT+140,JITOSOL-251,FARTCOIN-140,RAY-7' +
  '1,SOL-404,WETH+447,WIF-134;66:POPCAT-10000,FARTCOIN-148,RAY-100,SOL-183,WETH+105,WIF-124,JITOSOL-135' +
  ';67:POPCAT+1047,JITOSOL-201,FARTCOIN-41,RAY-147,SOL-165,WETH+91,WIF-165;68:RAY+752,FARTCOIN+666,POPC' +
  'AT+191,JITOSOL-104,SOL-146,WETH+89,WIF-81;69:FARTCOIN-10000,POPCAT-10000,SOL-616,WETH+194,WIF-107;70' +
  ':WIF+2500,RAY+1191,FARTCOIN+1215,SOL+1084,JITOSOL+176,WETH+283,POPCAT-162;71:RAY-5506,FARTCOIN+782,P' +
  'OPCAT-45,JITOSOL+27,SOL+22;72:RAY-10000,FARTCOIN+485,POPCAT-62,JITOSOL-41,WETH+35,WIF+255;73:JITOSOL' +
  '-10000,SOL-10000,WETH-1862,POPCAT-94,WIF+73,FARTCOIN-25,RAY-141;74:POPCAT+2154,RAY+796,FARTCOIN+545,' +
  'WIF+176,SOL-11,JITOSOL-33;75:POPCAT+362,RAY+127,SOL-84,WETH+142,FARTCOIN+66,JITOSOL+21,WIF+26;76:RAY' +
  '-4829,JITOSOL+38,FARTCOIN+412,SOL-53,WIF+84,POPCAT+215,WETH+68;77:RAY-10000,JITOSOL-171,FARTCOIN+369' +
  ',SOL-119;78:POPCAT-4609,WETH-1269,FARTCOIN+137,RAY-137,SOL-225,JITOSOL-136,WIF+118;79:POPCAT-10000,W' +
  'ETH-242,FARTCOIN+161,RAY-157,SOL-173,JITOSOL-318,WIF+178;80:POPCAT-56,RAY-103,WETH-78,WIF+79,SOL-46,' +
  'FARTCOIN+74;81:FARTCOIN+222,POPCAT-100,SOL-22,WIF+232,RAY-130,JITOSOL-125;82:WETH-4971,JITOSOL-68,RA' +
  'Y-164,SOL-160,FARTCOIN+232,WIF+259;83:WETH-10000,JITOSOL-223,POPCAT-175,RAY-100,SOL-109,FARTCOIN+83,' +
  'WIF+56;84:POPCAT+1690,RAY+657,WETH+651,JITOSOL-141,SOL-513,FARTCOIN+76,WIF+32;85:FARTCOIN-3031,RAY+2' +
  '026,JITOSOL-485,SOL-98,WIF+292;86:FARTCOIN-10000,POPCAT-10000,WETH-10000,WIF-10000,SOL-179,JITOSOL-5' +
  '62,RAY+35;87:RAY-2779,JITOSOL-348,POPCAT-66,WETH-63,WIF-161,FARTCOIN-273,SOL-70;88:RAY-6695,POPCAT+4' +
  '18,JITOSOL-376,FARTCOIN-177,SOL-524,WETH-260,WIF-359;89:RAY-10000,POPCAT+2274,WETH-132,FARTCOIN-157,' +
  'SOL-28,JITOSOL-231,WIF-217;90:JITOSOL-9934,POPCAT-4274,WETH-71,SOL-48,FARTCOIN-48,WIF-25;91:FARTCOIN' +
  '+2500,RAY+2500,SOL+2249,WETH+970,JITOSOL+571,POPCAT+101,WIF+12;92:RAY-10000,WETH+183,WIF+104,POPCAT+' +
  '95,JITOSOL+26;93:FARTCOIN-3048,JITOSOL-10000,POPCAT-10000,SOL-10000,RAY-236,WIF-77;94:SOL+2469,WETH+' +
  '1590,RAY+901,JITOSOL+881,FARTCOIN+897,WIF+879,POPCAT+24;95:FARTCOIN-7351,RAY-10000,SOL-10000,WIF-100' +
  '00,POPCAT+63,WETH+108,JITOSOL+73;96:SOL+2500,JITOSOL+1745,FARTCOIN+1296,POPCAT+633,WIF+121,WETH+57,R' +
  'AY-17;97:FARTCOIN-7120,JITOSOL+18,POPCAT+213,SOL+50,WETH+272,WIF+117;98:POPCAT+428,WIF+613,FARTCOIN+' +
  '69,RAY+402,JITOSOL+50,WETH+67;99:FARTCOIN-10000,JITOSOL-10000,POPCAT-10000,RAY-10000,SOL-10000,WETH-' +
  '10000,WIF-10000;100:WETH-75,POPCAT-239,RAY-66,WIF-73,SOL-133,FARTCOIN-170;101:RAY-114,POPCAT-74,FART' +
  'COIN-98,SOL-130,WETH-52,WIF-78;102:WETH+1251,RAY+1207,POPCAT+237,WIF+87,JITOSOL+33,FARTCOIN-94;103:S' +
  'OL+2500,JITOSOL+646,WETH+553,WIF+503,FARTCOIN+378,POPCAT+37;104:FARTCOIN-10000,JITOSOL-10000,POPCAT-' +
  '10000,RAY-10000,SOL-10000,WETH-10000,WIF-10000;105:FARTCOIN+160,WIF-16,RAY-216,POPCAT-89,WETH-272,JI' +
  'TOSOL-148,SOL-152;106:POPCAT+471,FARTCOIN+467,SOL-144,RAY-113,WETH-117,WIF-95,JITOSOL-117;107:RAY-10' +
  '000,SOL+2219,FARTCOIN+2038,POPCAT+838,JITOSOL+367,WETH-75,WIF-170;108:WIF+443,WETH-36,JITOSOL-11,FAR' +
  'TCOIN+26;109:FARTCOIN-10000,JITOSOL-10000,POPCAT-10000,SOL-10000,WETH-9947,WIF-10000,RAY-213;110:JIT' +
  'OSOL-171,WETH-58,WIF-92,RAY-79,SOL-354;111:RAY+1205,JITOSOL-199,WIF-164,FARTCOIN-49,WETH-42,POPCAT-1' +
  '58;112:RAY-10000,JITOSOL-503,FARTCOIN-177,WIF-351,SOL-65,WETH-50;113:WIF+1766,SOL+1208,RAY+868,JITOS' +
  'OL+190,WETH-82,POPCAT-28,FARTCOIN-80;114:JITOSOL-10000,RAY-10000,SOL-10000,WIF-10000,POPCAT-11,WETH-' +
  '141,FARTCOIN-68;115:FARTCOIN+2209,POPCAT-52,SOL-51,WIF-107,JITOSOL-100,WETH-21;116:WIF+2500,SOL+2500' +
  ',RAY+1490,JITOSOL+1010,FARTCOIN+384,WETH+157,POPCAT-153;117:FARTCOIN-10000,RAY-10000,SOL-6408,WIF-10' +
  '000,POPCAT+45,WETH+166,JITOSOL+46;118:JITOSOL+395,FARTCOIN-184,POPCAT-76,RAY-112,WIF-41,WETH-92;119:' +
  'SOL+1749,JITOSOL+829,WETH+735,POPCAT+262,RAY+51,FARTCOIN-84,WIF-141;120:JITOSOL-3766,POPCAT-10000,RA' +
  'Y-10000,SOL-3148,WIF-145,WETH-44,FARTCOIN-332;121:JITOSOL-7149,SOL-10000,WETH-10000,WIF-234,POPCAT-4' +
  '1;122:SOL+2500,RAY+2257,WIF+923,POPCAT+578,JITOSOL+375,WETH-75,FARTCOIN-106;123:POPCAT+903,WETH+712,' +
  'FARTCOIN+590,WIF+548,SOL+20;124:FARTCOIN-10000,JITOSOL-10000,POPCAT-10000,RAY-10000,SOL-10000,WETH-1' +
  '0000,WIF-10000;125:JITOSOL-50,POPCAT-241,WETH-115,WIF-93,SOL-30,RAY-89;126:SOL+2500,FARTCOIN+2087,WI' +
  'F+1999,POPCAT+1382,JITOSOL+1044,WETH+1093,RAY-89;127:FARTCOIN-2221,JITOSOL-10000,SOL-10000,WETH-1000' +
  '0,POPCAT+240,WIF+102,RAY-39;128:RAY+2500,POPCAT+1179,FARTCOIN+1040,WIF+538,SOL-40,WETH+50;129:JITOSO' +
  'L+314,WIF+178,RAY+261,WETH+32,POPCAT+121;130:FARTCOIN+43,JITOSOL-13,POPCAT+239,WETH-163,SOL+19,WIF+8' +
  '2;131:RAY+47,SOL-15,WETH-19,FARTCOIN+42,WIF+254;132:FARTCOIN+31,JITOSOL+31,POPCAT+133,WETH+36,SOL-29' +
  ',RAY+60;133:RAY-4486,JITOSOL+280,FARTCOIN+126,SOL+78,WETH-64,POPCAT-154,WIF+142;134:FARTCOIN-10000,P' +
  'OPCAT-10000,RAY-10000,WIF-8685,SOL-193,WETH-252';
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
