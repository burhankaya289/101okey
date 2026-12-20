import type { Action } from '@okey101/engine';
import type { CreateTableReq, CreateTableRes, FindTableReq, JoinTableReq, LeaveTableReq, PlayActionReq, TableRef } from '@okey101/shared';
import { supabase } from './supabase';

export interface WalletState { balance: number; dailyBonus: number; dailyBonusAvailable: boolean; unlimited?: boolean }
export interface DailyBonusResult { balance: number; claimed: boolean; dailyBonus: number }

export class ApiError extends Error {
  constructor(public code: string, message?: string) { super(message ?? code); }
}

async function call<Req, Res>(action: string, payload: Req): Promise<Res> {
  const { data, error } = await supabase.functions.invoke('player-api', { body: { action, payload } });
  if (error) {
    let body: any = data;
    const context = (error as any).context;
    if (!body && context && typeof context.json === 'function') {
      try { body = await context.clone().json(); } catch {
        try { body = { error: await context.clone().text() }; } catch { /* use SDK message */ }
      }
    }
    const message = String(body?.error ?? error.message ?? 'UNKNOWN');
    throw new ApiError(message.split(':')[0], message);
  }
  if (data?.error) throw new ApiError(String(data.error), String(data.error));
  return data?.data as Res;
}

export const api = {
  createTable: (d: CreateTableReq) => call<CreateTableReq, CreateTableRes>('create_table', d),
  joinTable: (d: JoinTableReq) => call<JoinTableReq, TableRef>('join_table', d),
  findTable: (d: FindTableReq) => call<FindTableReq, TableRef>('find_table', d),
  createBotTable: (d: { name: string; settings?: import('@okey101/engine').TableSettings }) => call<{ name: string; settings?: import('@okey101/engine').TableSettings }, TableRef>('create_bot_table', d),
  getWallet: (name: string) => call<{ name: string }, WalletState>('wallet', { name }),
  claimDailyBonus: () => call<Record<string, never>, DailyBonusResult>('daily_bonus', {}),
  leaveTable: (d: LeaveTableReq) => call<LeaveTableReq, { ok: true }>('leave_table', d),
  play: (tableId: string, action: Action) => call<PlayActionReq, { ok: true; serverNow: number }>('play', { tableId, action }),
};
