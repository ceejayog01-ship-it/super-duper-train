/** Paired BUY then SELL. Each leg counts only when its new ticket is visible in the positions table. */
import type { OpenPosition } from './positions';

export type Side = 'buy' | 'sell';
export interface PairDeps {
  /** Must throw if the positions table cannot be read. */
  readPositions(): Promise<OpenPosition[]>;
  submit(side: Side): Promise<{ outcome: string }>;
  wait(ms: number): Promise<unknown>;
}
export interface PairResult {
  buy_outcome: string; sell_outcome: string;
  buy_ticket: string | null; sell_ticket: string | null;
  both_positions_confirmed: boolean; reason: string;
}

const CLICKED = ['executed_confirmed', 'executed_unconfirmed'];

async function confirmTicket(deps: PairDeps, side: Side, lots: number, known: Set<string>, attempts: number): Promise<string | null> {
  for (let i = 0; i < attempts; i++) {
    const hit = (await deps.readPositions()).find(p => p.ticket && !known.has(p.ticket) && p.side === side && Math.abs(p.lots - lots) < 0.001);
    if (hit?.ticket) return hit.ticket;
    await deps.wait(700);
  }
  return null;
}

export async function runPair(deps: PairDeps, lots: number, attempts = 15): Promise<PairResult> {
  const r: PairResult = { buy_outcome: 'skipped', sell_outcome: 'skipped', buy_ticket: null, sell_ticket: null, both_positions_confirmed: false, reason: '' };
  const baseline = new Set((await deps.readPositions()).map(p => p.ticket!));

  r.buy_outcome = (await deps.submit('buy')).outcome;
  if (!CLICKED.includes(r.buy_outcome)) return { ...r, reason: 'buy_not_sent_or_rejected' };
  r.buy_ticket = await confirmTicket(deps, 'buy', lots, baseline, attempts);
  if (!r.buy_ticket) return { ...r, reason: 'buy_unconfirmed_sell_not_sent' };

  r.sell_outcome = (await deps.submit('sell')).outcome;
  if (!CLICKED.includes(r.sell_outcome)) return { ...r, reason: 'sell_not_sent_or_rejected' };
  r.sell_ticket = await confirmTicket(deps, 'sell', lots, new Set([...baseline, r.buy_ticket]), attempts);
  if (!r.sell_ticket) return { ...r, reason: 'sell_unconfirmed' };

  const final = await deps.readPositions();
  r.both_positions_confirmed = [r.buy_ticket, r.sell_ticket].every(t => final.some(p => p.ticket === t));
  r.reason = r.both_positions_confirmed ? 'ok' : 'position_missing_after_sell';
  return r;
}
