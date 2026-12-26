import type { Reading } from './index.js';
export function watch(options?: {
  port?: number;
  dir?: string;
  profile?: string;
  interval?: number;
  codex?: boolean;
  reader?: () => Promise<Reading[]>;
  deliver?: (text: string) => Promise<boolean>;
}): Promise<{ port: number; close(): Promise<void> }>;
export function readCodex(options?: { command?: string[]; timeout?: number }): Promise<Reading[]>;
export function relay(raw: string, dir?: string, at?: number): Reading[];
export function importClaude(dir?: string, now?: number): { at: number; rows: Reading[] } | null;
