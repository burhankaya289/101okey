import { useState } from 'react';
import type { AppUser } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { DEFAULT_SETTINGS, type TableSettings } from '@okey101/engine';
import { api } from '../api';
import { errMessage } from '../errors';
import { getStoredName } from '../hooks/useAuth';

function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return <div className="seg" role="group">{options.map((o) => <button type="button" key={String(o.v)} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.label}</button>)}</div>;
}
function Toggle({ value, onChange, label, detail }: { value: boolean; onChange: (v: boolean) => void; label: string; detail: string }) {
  return <div className="rule"><div className="name">{label}</div><button type="button" className="switch" role="switch" aria-checked={value} onClick={() => onChange(!value)} aria-label={label}/><div className="desc">{detail}</div></div>;
}
export function CreateTable({ user }: { user: AppUser }) {
  void user;
  const nav = useNavigate();
  const [s, setS] = useState<TableSettings>(structuredClone(DEFAULT_SETTINGS));
  const [opponentMode, setOpponentMode] = useState<'live'|'private'|'ai'>('live');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const up = (patch: Partial<TableSettings>) => setS((old) => ({ ...old, ...patch }));
  const submit = async () => {
    setBusy(true); setError(null);
    try { const r = opponentMode === 'ai' ? await api.createBotTable({ name: getStoredName(), settings: s }) : await api.createTable({ name: getStoredName(), settings: s, isPublic: opponentMode === 'live' }); nav(`/t/${r.tableId}`); }
    catch (e) { setError(errMessage(e)); setBusy(false); }
  };
  return <div className="page"><div className="column">
    <div className="row" style={{ marginBottom: 16 }}><button className="tbtn ghost sm" onClick={() => nav('/')}>Geri</button></div>
    <h1 className="title">Masa Kur</h1>
    <div className="fee-note">Oyun türü, yardım, katlama, el sayısı ve masa ücreti birbirinden bağımsız ayarlanır.</div>
    <div className="field"><span>OYUN TÜRÜ</span><Seg value={s.mode} options={[{v:'single',label:'Tekli'},{v:'teams',label:'Eşli (2’ye 2)'}]} onChange={(mode) => up({mode})}/></div>
    <div className="field"><span>YARDIM</span><Seg value={s.assisted ? 'assisted' : 'manual'} options={[{v:'assisted',label:'Yardımlı'},{v:'manual',label:'Yardımsız'}]} onChange={(v) => up({assisted:v === 'assisted'})}/><small className="muted">Yardımlı modda per ve taş dizme desteği açık olur.</small></div>
    <div className="field"><span>KATLAMA</span><Seg value={s.doubling ? 'on' : 'off'} options={[{v:'on',label:'Katlamalı'},{v:'off',label:'Katlamasız'}]} onChange={(v) => up({doubling:v === 'on', rules:{...s.rules,k4:v === 'on'}})}/></div>
    <div className="field"><span>EL SAYISI</span><Seg value={s.hands} options={Array.from({length:10},(_,i)=>({v:i+1,label:String(i+1)}))} onChange={(hands) => up({hands: hands as TableSettings['hands']})}/></div>
    <label className="field"><span>MASA GİRİŞ ÜCRETİ (JETON / OYUNCU)</span><input className="input" type="number" min="10" max="100000" step="10" value={s.tableFee} onChange={(e) => up({tableFee:Math.min(100000,Math.max(10,Math.round(Number(e.target.value)||10)))})}/><small className="muted">Her oyuncu bu miktarı öder. Dört kişilik masada toplam ödül 4 katıdır.</small></label>
    <div className="field"><span>TUR SÜRESİ</span><Seg value={s.turnSeconds} options={[20,30,45,60].map(v=>({v,label:`${v} sn`}))} onChange={(turnSeconds)=>up({turnSeconds})}/></div>
    {s.mode === 'teams' && <div className="field"><span>EŞLİ BİTİŞ ÖDÜLÜ</span><Seg value={s.finishReward} options={[{v:'finisher',label:'Biten -101 alır'},{v:'opponents',label:'Rakip takım +101 yer'}]} onChange={(finishReward)=>up({finishReward})}/></div>}
    <div className="field"><span>RAKİP TÜRÜ</span><Seg value={opponentMode} options={[{v:'live',label:'Canlı Oyuncular'},{v:'ai',label:'YZ Rakipler'},{v:'private',label:'Özel Masa'}]} onChange={setOpponentMode}/><small className="muted">Özel masa kodla paylaşılır. YZ masasında 3 yapay zekâ rakip bulunur.</small></div>
    <div className="field"><span>EK 101 KURALLARI</span>
      <Toggle value={s.rules.k1} onChange={v=>up({rules:{...s.rules,k1:v}})} label="İlk tur yandan alma yok" detail="İlk tur boyunca oyuncular yalnızca desteden taş çeker."/>
      <Toggle value={s.rules.k2} onChange={v=>up({rules:{...s.rules,k2:v}})} label="Yandan açtırma cezası" detail="Yandan alınan taşla açtırma cezası uygulanır."/>
      <Toggle value={s.rules.k3} onChange={v=>up({rules:{...s.rules,k3:v}})} label="Gösterge eşi çiftte joker" detail="Gösterge eşinin çiftte joker sayılması."/>
      <Toggle value={s.rules.k5} onChange={v=>up({rules:{...s.rules,k5:v}})} label="Çifte gitme deklarasyonu" detail="Çifte gideceğini önceden ilan et."/>
      <Toggle value={s.rules.k6} onChange={v=>up({rules:{...s.rules,k6:v}})} label="Yüksek açılış bonusu" detail="Yüksek seri veya çift açılışına bonus."/>
      <Toggle value={s.rules.k8} onChange={v=>up({rules:{...s.rules,k8:v}})} label="Çalınan okeyi saklama" detail="Alınan okey elde tutulabilir."/>
      <Toggle value={s.rules.k9} onChange={v=>up({rules:{...s.rules,k9:v}})} label="Manuel işlek/okey okuma" detail="İşlek taş cezası manuel bildirimle uygulanır."/>
      <Toggle value={s.rules.k10} onChange={v=>up({rules:{...s.rules,k10:v}})} label="Cezasız iade" detail="Kullanılamayan yandan taş cezasız geri verilebilir."/>
    </div>
    <button className="tbtn" style={{width:'100%'}} disabled={busy} onClick={submit}>{busy?'Masa kuruluyor…':'Masayı Kur'}</button>
    {error && <div className="error">{error}</div>}
  </div></div>;
}
