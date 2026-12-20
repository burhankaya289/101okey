import { useEffect, useMemo, useState } from 'react';
import type { PrivateHandView, PublicMatchView } from '@okey101/engine';
import type { HandDoc, TableDoc } from '@okey101/shared';
import { supabase } from '../supabase';

export interface TableState {
  table: TableDoc | null;
  view: PublicMatchView | null;
  hand: PrivateHandView | null;
  missing: boolean;
  offset: number;
}

function mapTable(row: any): TableDoc {
  return {
    code: row.code, isPublic: row.is_public, status: row.status, hostUid: row.host_uid,
    createdAt: new Date(row.created_at).getTime(), updatedAt: new Date(row.updated_at).getTime(),
    serverNow: Date.now(), settings: row.settings, seats: row.seats, seatCount: row.seat_count,
    viewJson: row.view_json ? JSON.stringify(row.view_json) : null,
    coinPool: row.coin_pool, payoutProcessed: row.payout_processed,
  };
}

export function useTable(tableId: string | undefined, uid: string | undefined): TableState {
  const [table, setTable] = useState<TableDoc | null>(null);
  const [missing, setMissing] = useState(false);
  const [handDoc, setHandDoc] = useState<HandDoc | null>(null);

  useEffect(() => {
    if (!tableId || !uid) return;
    let active = true;
    const refresh = async () => {
      const [{ data: tableRow, error: tableError }, { data: handRow }] = await Promise.all([
        supabase.from('game_tables').select('*').eq('id', tableId).maybeSingle(),
        supabase.from('game_hands').select('hand_json').eq('table_id', tableId).eq('user_id', uid).maybeSingle(),
      ]);
      if (!active) return;
      if (tableError) { console.error('table query', tableError); return; }
      if (!tableRow) {
        setMissing(true); setTable(null); setHandDoc(null); return;
      }
      setMissing(false);
      setTable(mapTable(tableRow));
      setHandDoc(handRow ? { json: JSON.stringify(handRow.hand_json), updatedAt: Date.now() } : null);
    };

    void refresh();
    const channel = supabase.channel(`table-${tableId}-${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_tables', filter: `id=eq.${tableId}` }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_hands', filter: `table_id=eq.${tableId}` }, () => { void refresh(); })
      .subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [tableId, uid]);

  const view = useMemo(() => {
    if (!table?.viewJson) return null;
    try { return JSON.parse(table.viewJson) as PublicMatchView; } catch { return null; }
  }, [table?.viewJson]);
  const hand = useMemo(() => {
    if (!handDoc?.json) return null;
    try { return JSON.parse(handDoc.json) as PrivateHandView; } catch { return null; }
  }, [handDoc?.json]);

  return { table, view, hand, missing, offset: 0 };
}

export function useServerClock(_offset: number, ms = 250): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
