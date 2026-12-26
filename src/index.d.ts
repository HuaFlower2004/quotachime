export type Provider = 'codex' | 'claude';
export interface Settings {
  levels: number[];
  desktop: boolean;
  resets: boolean;
  muteUntil: number;
  quietStart: number | null;
  quietEnd: number | null;
  lang: 'en' | 'zh';
  forecastMinutes: number;
}
export interface Point {
  at: number;
  used: number;
  reset: number | null;
}
export interface Reading extends Point {
  provider: Provider;
  id: string;
  minutes: number;
}
export type Alert = {
  provider: Provider;
  minutes: number;
  at: number;
  kind: 'threshold' | 'reset' | 'pace';
  used: number;
  level: number;
  muted: boolean;
  estimate?: number;
  confirmed?: boolean;
  delivery?: 'pending' | 'failed' | 'requested' | 'suppressed' | 'expired';
};
export interface State {
  version: 1;
  settings: Settings;
  windows: Record<string, Reading>;
  history: Record<string, Point[]>;
  events: Alert[];
  health: Partial<Record<Provider, { at: number; ids: string[]; error: string | null }>>;
  sent: Record<string, unknown>;
}
export type Projection =
  | {
      reason: 'ready';
      samples: number;
      span: number;
      allowance: number;
      rate: number;
      low: number;
      high: number;
      eta: number;
      minutes: number;
      risk: boolean;
    }
  | { reason: 'stale' | 'no-reset' | 'exhausted' | 'warming' | 'flat' };
export const defaults: Settings;
export const providers: Provider[];
export const examples: Record<string, unknown>;
export function nowSec(): number;
export function newState(): State;
export function demoState(now?: number): State;
export function preferences(prev: Settings, change: Partial<Settings>): Settings;
export function fromCodex(result: unknown, at?: number): Reading[];
export function fromClaude(result: unknown, at?: number): Reading[];
export function ingest(
  state: State,
  provider: Provider,
  rows: Array<Pick<Reading, 'used' | 'reset' | 'minutes'>>,
  at?: number,
  error?: string | null,
): void;
export function statusOf(
  state: State,
  reading?: Reading,
  now?: number,
): 'waiting' | 'elapsed' | 'live' | 'stale';
export function forecast(state: State, reading?: Reading, now?: number): Projection;
export function historyCSV(state: State, now?: number): string;
export function pulse(state: State, now?: number): Alert[];
export function quiet(settings: Settings, now: number): boolean;
export function label(minutes: number, zh?: boolean): string;
export function describe(event: Alert, zh?: boolean): string;
