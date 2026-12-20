/** Execute each newly approved signal while preserving every pre-existing position. */
import type { OpenPosition } from './positions';
import type { ApprovedOrder } from './signalRisk';

export interface ExecDeps {
  readPositions(): Promise<OpenPosition[]>;
  /** Fresh quote, account, position and risk check immediately before submission. */
  revalidate(): Promise<ApprovedOrder | null>;
  submit(order: ApprovedOrder): Promise<{ outcome: string }>;
  /** Emergency-close is permitted only for the newly opened ticket if its stops fail verification. */
  setStops(ticket: string, sl: number, tp: number): Promise<unknown>;
  close(tickets: string[]): Promise<unknown>;
  wait(ms: number): Promise<unknown>;
}
export interface ExecResult { status: 'EXECUTED' | 'NOT_OPENED' | 'CHECK_ACCOUNT'; reason: string; closed: string[]; ticket: string | null; }

export async function executeApprovedSignal(deps: ExecDeps, attempts = 15): Promise<ExecResult> {
  const before = await deps.readPositions();
  const baselineTickets = new Set(before.map(p => p.ticket).filter((t): t is string => !!t));
  const done = (status: ExecResult['status'], reason: string, ticket: string | null = null, closed: string[] = []): ExecResult => ({ status, reason, closed, ticket });

  // Existing positions are deliberately allowed. They remain untouched; the risk gate
  // accounts for their symbol exposure before approving an additional entry.
  if (before.some(p => !p.ticket)) {
    return done('CHECK_ACCOUNT', 'existing_position_ticket_unreadable_cannot_safely_distinguish_new_entry');
  }

  const order = await deps.revalidate();
  if (!order) return done('NOT_OPENED', 'signal_failed_fresh_risk_revalidation');

  // Prevent a concurrent run from creating a duplicate while allowing positions
  // that were already present in the initial snapshot to remain open.
  const immediatelyBefore = await deps.readPositions();
  const unexpected = immediatelyBefore.filter(p => !p.ticket || !baselineTickets.has(p.ticket));
  if (unexpected.length) return done('NOT_OPENED', 'new_position_appeared_before_submission_duplicate_entry_prevented');

  const { outcome } = await deps.submit(order);
  if (outcome !== 'executed_confirmed') return done(outcome === 'executed_unconfirmed' ? 'CHECK_ACCOUNT' : 'NOT_OPENED', `order_${outcome}`);

  let position: OpenPosition | undefined;
  for (let i = 0; i < attempts && !position; i++) {
    position = (await deps.readPositions()).find(p => p.ticket && !baselineTickets.has(p.ticket) && p.side === order.side && Math.abs(p.lots - order.lots) < 0.001);
    if (!position) await deps.wait(700);
  }
  if (!position?.ticket) return done('CHECK_ACCOUNT', 'broker_confirmed_order_but_new_position_ticket_not_found');

  try {
    await deps.setStops(position.ticket, order.stopLoss, order.takeProfit);
  } catch (error) {
    // Never close baseline tickets. Only the new ticket created by this signal is eligible.
    await deps.close([position.ticket]).catch(() => {});
    const stillOpen = (await deps.readPositions()).some(p => p.ticket === position!.ticket);
    return done('CHECK_ACCOUNT', `stops_not_verified:${error instanceof Error ? error.message : String(error)}; emergency_close_${stillOpen ? 'not_confirmed' : 'confirmed'}`, position.ticket, stillOpen ? [] : [position.ticket]);
  }
  return done('EXECUTED', 'new_signal_executed_existing_positions_preserved_new_position_and_stops_verified', position.ticket);
}
