import * as fs from 'node:fs';
import * as path from 'node:path';

export type EntrySide = 'buy' | 'sell';
interface Slot { status: 'empty' | 'reserved' | 'confirmed' | 'uncertain'; ticket: string | null; strategy?: string; symbol?: string; reservedAt?: string; }
export interface SelectorDiscoveryState {
  schema: 1; mode: 'selector-discovery'; runId: string; initializedAt: string;
  baselineTickets: string[]; buy: Slot; sell: Slot; complete: boolean;
}
const emptySlot = (): Slot => ({ status: 'empty', ticket: null });
export function selectorDiscoveryEnabled(env: NodeJS.ProcessEnv = process.env): boolean { return env.SELECTOR_DISCOVERY_MODE === 'true'; }
function statePath(): string { return path.resolve(process.env.SELECTOR_DISCOVERY_STATE_FILE || 'artifacts/selector-discovery/state.json'); }
function readState(): SelectorDiscoveryState {
  const file = statePath();
  if (!fs.existsSync(file)) throw new Error('selector_discovery_state_missing_initialize_workflow_state_first');
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as SelectorDiscoveryState;
  if (parsed.schema !== 1 || parsed.mode !== 'selector-discovery') throw new Error('selector_discovery_state_invalid');
  return parsed;
}
function writeState(state: SelectorDiscoveryState): void {
  const file = statePath(); fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', { flag: 'w' }); fs.renameSync(tmp, file);
}
export function initializeSelectorDiscoveryState(runId: string, baselineTickets: string[] = []): SelectorDiscoveryState {
  const state: SelectorDiscoveryState = { schema: 1, mode: 'selector-discovery', runId, initializedAt: new Date().toISOString(), baselineTickets: [...new Set(baselineTickets)], buy: emptySlot(), sell: emptySlot(), complete: false };
  writeState(state); return state;
}
export function selectorDiscoveryCanEnter(side: EntrySide): { allowed: boolean; reason: string } {
  if (!selectorDiscoveryEnabled()) return { allowed: true, reason: 'selector_discovery_mode_disabled' };
  const state = readState(); const slot = state[side];
  if (state.complete || (state.buy.status === 'confirmed' && state.sell.status === 'confirmed')) return { allowed: false, reason: 'both_direction_tickets_confirmed_all_entries_stopped' };
  if (slot.status !== 'empty') return { allowed: false, reason: `${side}_slot_${slot.status}_second_entry_blocked` };
  return { allowed: true, reason: 'first_entry_for_direction_allowed' };
}
export function reserveSelectorDiscoveryEntry(side: EntrySide, strategy: string, symbol: string): boolean {
  if (!selectorDiscoveryEnabled()) return true;
  const state = readState(); const slot = state[side];
  if (state.complete || slot.status !== 'empty') return false;
  slot.status = 'reserved'; slot.strategy = strategy; slot.symbol = symbol; slot.reservedAt = new Date().toISOString();
  writeState(state); return true;
}
export function confirmSelectorDiscoveryEntry(side: EntrySide, ticket: string): void {
  if (!selectorDiscoveryEnabled()) return;
  const state = readState(); const slot = state[side];
  if (slot.status !== 'reserved' || !ticket || state.baselineTickets.includes(ticket)) throw new Error(`selector_discovery_ticket_confirmation_invalid:${side}`);
  slot.status = 'confirmed'; slot.ticket = ticket;
  state.complete = state.buy.status === 'confirmed' && state.sell.status === 'confirmed';
  writeState(state);
}
export function releaseSelectorDiscoveryEntry(side: EntrySide, uncertain = false): void {
  if (!selectorDiscoveryEnabled()) return;
  const state = readState(); const slot = state[side];
  if (slot.status !== 'reserved') return;
  slot.status = uncertain ? 'uncertain' : 'empty'; slot.ticket = null;
  writeState(state);
}
