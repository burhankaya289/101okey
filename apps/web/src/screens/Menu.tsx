import { useEffect, useState } from 'react';
import type { AppUser } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { t } from '@okey101/shared';
import { DEFAULT_SETTINGS } from '@okey101/engine';
import { api } from '../api';
import { errMessage } from '../errors';
import { getStoredName, setStoredName } from '../hooks/useAuth';

export function Menu({ user }: { user: AppUser }) {
  const nav = useNavigate();
  const [name, setName] = useState(getStoredName());
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<number | null>(null);
  const [dailyBonusAvailable, setDailyBonusAvailable] = useState(false);
  const [walletBusy, setWalletBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.getWallet(name).then((result) => {
      if (active) { setWallet(result.balance); setDailyBonusAvailable(result.dailyBonusAvailable); }
    }).catch((e) => { if (active) setError(errMessage(e)); });
    return () => { active = false; };
  }, [name]);

  const claimDailyBonus = async () => {
    setWalletBusy(true);
    try {
      const result = await api.claimDailyBonus();
      setWallet(result.balance);
      setDailyBonusAvailable(false);
      setError(null);
    } catch (e) { setError(errMessage(e)); }
    finally { setWalletBusy(false); }
  };
  const run = async (kind: string, fn: () => Promise<{ tableId: string }>) => {
    setBusy(kind); setError(null); setStoredName(name);
    try { const r = await fn(); nav(`/t/${r.tableId}`); }
    catch (e) { setError(errMessage(e)); }
    finally { setBusy(null); }
  };
  return (
    <main className="page home-page">
      <div className="home-shell">
        <header className="home-header">
          <div className="brand-mark"><span>101</span><i>OKEY</i></div>
          <div className="home-header-right">
            <div className="online-pill"><span /> CANLI OYUN</div>
            <div className="wallet-pill">🪙 {wallet === null ? '—' : wallet.toLocaleString('tr-TR')} jeton</div>
            <button className="daily-bonus-button" disabled={!dailyBonusAvailable || walletBusy} onClick={claimDailyBonus}>
              {walletBusy ? '…' : dailyBonusAvailable ? '+250 Günlük Ödül' : 'Günlük Ödül Alındı'}
            </button>
          </div>
        </header>
        <section className="hero-panel">
          <div className="hero-copy">
            <div className="eyebrow">ARKADAŞLARINLA • HER ZAMAN • HER YERDE</div>
            <h1>101 Okey<br /><em>heyecanı başlasın!</em></h1>
            <p>Masana geç, taşlarını diz ve 101'e ilk sen açıl.</p>
            <div className="hero-tags"><span>✦ 1.000 başlangıç jetonu</span><span>♟ 4 kişilik masalar</span></div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-glow" />
            <div className="art-tile tile-a"><b>7</b><small>●</small></div>
            <div className="art-tile tile-b"><b>8</b><small>●</small></div>
            <div className="art-tile tile-c"><b>9</b><small>●</small></div>
            <div className="art-spark">✦</div>
          </div>
        </section>
        <section className="home-content">
          <div className="home-section-title"><div><span>OYUNA KATIL</span><h2>Nasıl oynamak istersin?</h2></div><div className="section-spark">✦</div></div>
          <label className="field home-name-field">
            <span>OYUNCU ADIN</span>
            <input className="input" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder={t('menu.namePlaceholder')} />
          </label>
          <div className="home-actions">
            <button className="home-action action-quick" disabled={!!busy} onClick={() => run('ai', () => api.createBotTable({ name, settings: DEFAULT_SETTINGS }))}>
              <span className="action-icon">🤖</span><span className="action-copy"><b>{busy === 'ai' ? 'YZ hazırlanıyor…' : 'YZ’ye Karşı Oyna'}</b><small>3 yapay zekâ rakibe karşı oyna</small></span><span className="action-arrow">›</span>
            </button>
            <button className="home-action action-quick" disabled={!!busy} onClick={() => run('find', () => api.findTable({ name }))}>
              <span className="action-icon">⚡</span><span className="action-copy"><b>{busy === 'find' ? 'Masa aranıyor…' : 'Hemen Oyna'}</b><small>Gerçek oyuncularla eşleş</small></span><span className="action-arrow">›</span>
            </button>
            <button className="home-action action-create" disabled={!!busy} onClick={() => { setStoredName(name); nav('/create'); }}>
              <span className="action-icon">＋</span><span className="action-copy"><b>Masa Kur</b><small>Canlı veya arkadaşlarınla özel masa kur</small></span><span className="action-arrow">›</span>
            </button>
          </div>
          <div className="join-panel">
            <div className="join-heading"><span className="join-icon">♧</span><div><b>Arkadaşına Katıl</b><small>Paylaşılan masa kodunu gir</small></div></div>
            <div className="join-controls">
              <input className="input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="6 HANELİ MASA KODU" maxLength={6} />
              <button className="join-button" disabled={!!busy || code.length < 6} onClick={() => run('join', () => api.joinTable({ name, code }))}>{busy === 'join' ? '…' : 'Katıl'}</button>
            </div>
          </div>
          {error && <div className="error">{error}</div>}
          <footer className="home-footer"><span>{t('menu.guest')} · Masa giriş ücreti 100 jeton</span><span>OYUNCU ID · {user.uid.slice(0, 6).toUpperCase()}</span></footer>
        </section>
      </div>
    </main>
  );
}
