import { httpsCallable } from 'firebase/functions';
import type { Action } from '@okey101/engine';
import type { CreateTableReq, CreateTableRes, FindTableReq, JoinTableReq, LeaveTableReq, PlayActionReq, TableRef } from '@okey101/shared';
import { functions } from './firebase';

export interface WalletState { balance: number; dailyBonus: number; dailyBonusAvailable: boolean }
export interface DailyBonusResult { balance: number; claimed: boolean; dailyBonus: number }

export class ApiError extends Error {
  constructor(public code: string, message?: string) { super(message ?? code); }
}

async function call<Req, Res>(name: string, data: Req): Promise<Res> {
  try {
    const fn = httpsCallable<Req, Res>(functions, name);
    const r = await fn(data);
    return r.data;
  } catch (e: any) {
    const code = e?.details?.code ?? e?.message ?? e?.code ?? 'unknown';
    throw new ApiError(String(code).replace(/^functions\//, ''), e?.message);
  }
}

export const api = {
  createTable: (d: CreateTableReq) => call<CreateTableReq, CreateTableRes>('createTable', d),
  joinTable: (d: JoinTableReq) => call<JoinTableReq, TableRef>('joinTable', d),
  findTable: (d: FindTableReq) => call<FindTableReq, TableRef>('findTable', d),
  createBotTable: (d: { name: string }) => call<{ name: string }, { tableId: string; code: string }>('createBotTable', d),
  getWallet: () => call<Record<string, never>, WalletState>('getWallet', {}),
  claimDailyBonus: () => call<Record<string, never>, DailyBonusResult>('claimDailyBonus', {}),
  leaveTable: (d: LeaveTableReq) => call<LeaveTableReq, { ok: true }>('leaveTable', d),
  play: (tableId: string, action: Action) => call<PlayActionReq, { ok: true; serverNow: number }>('playAction', { tableId, action }),
};
