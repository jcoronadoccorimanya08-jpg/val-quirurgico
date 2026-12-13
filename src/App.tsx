import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sync } from './lib/syncSetup';
import { ConfettiHost } from './components/Confetti';
import { TestBar } from './components/TestBar';
import { BottomNav, ToastHost, type Tab } from './components/ui';
import { UpdateBanner, useServiceWorker } from './components/UpdateBanner';
import { canShareFiles, downloadBackupText, serializeBackup, shareBackupText } from './lib/backup';
import { allSegmentProgress, lastPlayableDay, placeOn, weeklyPcts } from './lib/engine';
import { takePickerHold } from './lib/picker';
import { publishPlace } from './lib/place';
import { toast } from './lib/feedback';
import { useMediaQuery, useToday } from './lib/hooks';
import { focusMarks, marksText, readFocusDays } from './lib/focus';
import { readAppStars } from './lib/otherApps';
import { applyLook, readLook, type Look } from './lib/look';
import { pendingChests, specialStatus } from './lib/rewards';
import { actions, currentBackup, getState, lock, onSaveError, useStore } from './lib/store';
import { setTeamTest, writeShare } from './lib/team';
import { askSleep, buildWidgetPayload, sendAvisos, sendWidget } from './lib/widget';
import type { ISODate } from './lib/dates';
import { LockScreen } from './screens/Lock';
import { Onboarding } from './screens/Onboarding';
import { ProgressScreen } from './screens/Progress';
import { RewardsScreen } from './screens/Rewards';
import { SettingsScreen } from './screens/Settings';
import { TodayScreen } from './screens/Today';

function useLook(look: Look) {
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  useLayoutEffect(() => {
    applyLook(look, prefersDark);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look.theme, look.accent, look.size, prefersDark]);
}

export function App() {
  const sw = useServiceWorker();
  const { phase, state, hasBio, test } = useStore();
  const realToday = useToday();
  // En modo prueba, «hoy» es la fecha simulada.
  const today = test?.date ?? realToday;
  setTeamTest(Boolean(test));
  const [tab, setTab] = useState<Tab>('hoy');
  const [selected, setSelected] = useState<ISODate>(today);
  const [curtain, setCurtain] = useState(false);
  const hiddenAt = useRef<number | null>(null);
  const lastToday = useRef(today);

  useLook(state ? { theme: state.settings.theme, accent: state.settings.accent ?? 'verde', size: state.settings.textSize ?? 'normal' } : readLook());
  useEffect(() => onSaveError((m) => toast(m, 'error')), []);

  // Semana victoriosa: publica solo tus porcentajes semanales (números) para que Bitácora los lea.
  // Widget de Android: si Val Q se abrió desde la app «Rachas», le manda el resumen que muestra el widget.
  useEffect(() => {
    if (!state) return;
    // 3.14: el gran premio compartido se reclama en Val Q (Bitácora ya no muestra premios).
    writeShare({ start: state.settings.startDate, weeks: weeklyPcts(state.settings, state.days, today), ...(state.settings.grand?.claimedAt ? { grandClaimed: true } : {}) });
    sendWidget(buildWidgetPayload(state, today, { test: Boolean(test) }));
    // 3.15: BilleFlash cambia sola a bolivianos o soles según dónde estás (solo el lugar, nada más).
    publishPlace(placeOn(state.settings, today), Boolean(test));
  }, [state, today, test]);

  // 3.15: la meta sube 5 % cada 2 semanas ganadas seguidas (hasta 85 %).
  useEffect(() => {
    if (phase !== 'unlocked' || test) return;
    const goal = actions.bumpGoal(today);
    if (goal) toast(`🎯 2 semanas ganadas seguidas: tu meta del día sube a ${goal} %.`, 'reward');
  }, [phase, today, test]);

  // Rachas: las horas de tus avisos del celular (mañana, noche y a la cama).
  const avisos = state?.settings.avisos;
  useEffect(() => {
    if (state) sendAvisos(avisos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avisos, Boolean(state)]);

  // Al volver a la app (por ejemplo, después de darle el permiso a Rachas), se pide otra vez tu sueño.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') askSleep();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Bloqueo automático y cortina de privacidad al salir de la app.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        setCurtain(true);
        return;
      }
      const minutes = getState()?.settings.autoLockMinutes ?? 1;
      // 3.15: si saliste para elegir un archivo (tu audio, un respaldo), no se bloquea al volver.
      const picking = takePickerHold();
      if (!picking && hiddenAt.current !== null && Date.now() - hiddenAt.current >= minutes * 60_000) lock();
      hiddenAt.current = null;
      setCurtain(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (phase === 'unlocked') setSelected(today);
    else setTab('hoy');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    if (lastToday.current !== today) {
      setSelected((sel) => (sel === lastToday.current ? today : sel));
      lastToday.current = today;
    }
  }, [today]);

  // Al desbloquear: trae lo último de tu otro dispositivo (y sube lo pendiente).
  useEffect(() => {
    if (phase === 'unlocked') void sync.syncNow();
  }, [phase]);

  // Focus Flow (en este teléfono): lo que hiciste ahí se marca solo aquí (Bloque profundo, Lectura, Gym, Anki…)
  // y tus café-siestas quedan en «Mi sueño».
  useEffect(() => {
    if (phase !== 'unlocked') return;
    const apply = () => {
      const st = getState();
      if (!st || document.visibilityState !== 'visible') return;
      const { marks, naps } = focusMarks(st, readFocusDays(), today);
      if (!actions.markFromFocus(marks, naps)) return;
      const what = [marks.length ? `✅ ${marksText(marks)}` : '', naps.length ? '☕ tu siesta en «Mi sueño»' : ''].filter(Boolean).join(' · ');
      toast(`Desde Focus Flow: ${what}`, 'reward');
    };
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => document.removeEventListener('visibilitychange', apply);
  }, [phase, today]);

  // Las ⭐ de Bitácora y Focus Flow llegan a Premios. Leído de este teléfono y solo números (otherApps.ts).
  // Desde la 3.14 ya no se lee Mi Diario: «Diario del día» lo marcas tú.
  useEffect(() => {
    if (phase !== 'unlocked') return;
    const apply = () => {
      const st = getState();
      if (!st || document.visibilityState !== 'visible') return;
      actions.updateAppStars(readAppStars(), today);
    };
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => document.removeEventListener('visibilitychange', apply);
  }, [phase, today]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  const updateBanner = <UpdateBanner needRefresh={sw.needRefresh} onUpdate={sw.update} />;

  if (phase === 'loading') return <div className="app" aria-busy="true" />;
  if (phase === 'setup')
    return (
      <>
        <Onboarding today={today} updateBanner={updateBanner} />
        <ToastHost />
      </>
    );
  if (phase === 'locked' || !state)
    return (
      <>
        <LockScreen hasBio={hasBio} updateBanner={updateBanner} />
        <ToastHost />
      </>
    );

  const s = state.settings;
  const playable = lastPlayableDay(s, today);
  const sel = today < s.startDate ? today : selected < s.startDate ? s.startDate : selected > playable ? playable : selected;
  const progress = allSegmentProgress(s, state.days, today);
  const badge = pendingChests(progress, state).length + (specialStatus(s, progress, today).kind === 'available' ? 1 : 0);

  const quickBackup = async () => {
    try {
      const rec = await currentBackup();
      if (!rec) return;
      const text = serializeBackup(rec);
      if (canShareFiles()) {
        if ((await shareBackupText(text)) === 'cancelled') return;
      } else downloadBackupText(text);
      actions.markBackup();
      toast('Respaldo listo.', 'success');
    } catch {
      toast('No se pudo crear el respaldo. Prueba desde Ajustes → Respaldo.', 'error');
    }
  };

  return (
    <>
      <div className="app">
        {test && <TestBar date={test.date} />}
        {updateBanner}
        {tab === 'hoy' && (
          <TodayScreen
            state={state}
            today={today}
            hasBio={hasBio}
            selected={sel}
            onSelect={setSelected}
            onGoRewards={() => setTab('premios')}
            onBackup={() => void quickBackup()}
          />
        )}
        {tab === 'premios' && <RewardsScreen state={state} today={today} />}
        {tab === 'avance' && (
          <ProgressScreen
            state={state}
            today={today}
            onOpenDay={(d) => {
              setSelected(d);
              setTab('hoy');
            }}
          />
        )}
        {tab === 'ajustes' && <SettingsScreen state={state} today={today} hasBio={hasBio} />}
      </div>
      <BottomNav tab={tab} onChange={setTab} rewardsPending={badge} />
      <ToastHost />
      <ConfettiHost />
      {curtain && (
        <div className="curtain" aria-hidden="true">
          <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" />
        </div>
      )}
    </>
  );
}
