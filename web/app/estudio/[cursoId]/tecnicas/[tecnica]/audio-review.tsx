"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SourceNote } from "@/components/generation/source-note";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, btnSecondary, card, EmptyState, field, muted, ProgressBar, warning } from "@/components/study-ui";
import { SessionEnd, useTechniqueSession, type TechniqueProps } from "@/components/techniques/session";
import { audioQueue, chunkSpeech, pickVoice, type Lang } from "@/lib/study/speech";

const PAUSES = [3, 5, 8, 12];
const RATES = [0.8, 1, 1.2, 1.5];
const COUNTS = [10, 20, 40];
/** Silencio entre una tarjeta y la siguiente. */
const GAP_MS = 1500;

type Phase = "pregunta" | "pausa" | "respuesta";
const supported = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
const noop = () => () => undefined;

/** Voces del equipo. Varios navegadores las cargan tarde: null mientras no se sepa. */
function useVoices(): SpeechSynthesisVoice[] | null {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | null>(null);
  useEffect(() => {
    if (!supported()) return;
    const synth = window.speechSynthesis;
    const read = () => {
      const v = synth.getVoices();
      if (v.length) setVoices(v);
    };
    const first = setTimeout(read, 0);
    // Pasado este tiempo sin ninguna, se asume que el equipo no tiene.
    const giveUp = setTimeout(() => setVoices((v) => v ?? synth.getVoices()), 2500);
    synth.addEventListener?.("voiceschanged", read);
    return () => {
      clearTimeout(first);
      clearTimeout(giveUp);
      synth.removeEventListener?.("voiceschanged", read);
    };
  }, []);
  return voices;
}

/** Mantiene la pantalla encendida mientras suena; el sistema la suelta al cambiar de app, y se vuelve a pedir. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((l) => {
        if (over) void l.release().catch(() => undefined);
        else lock = l;
      }, () => undefined);
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

/** Repaso por audio: pregunta, silencio para responder en voz alta y respuesta. */
export function AudioReview({ courseId, topicId, items }: TechniqueProps) {
  const { cards: all, excluded } = useMemo(() => audioQueue(items), [items]);
  // En el servidor se supone que sí: el aviso solo aparece si el navegador de verdad no puede.
  const can = useSyncExternalStore(noop, supported, () => true);
  const voices = useVoices();
  const [count, setCount] = useState(20);
  const [pause, setPause] = useState(5);
  const [rate, setRate] = useState(1);
  const [stage, setStage] = useState<"inicio" | "sonando" | "fin">("inicio");
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [phase, setPhase] = useState<Phase>("pregunta");
  const [left, setLeft] = useState(0);
  const [heard, setHeard] = useState(0);
  const [mute, setMute] = useState(false);
  const { begin, finish, failed, retry } = useTechniqueSession("audio", courseId, topicId);

  const cards = useMemo(() => all.slice(0, count), [all, count]);
  /** Cada reproducción tiene un número; al cambiarlo, la anterior se detiene en su siguiente paso. */
  const run = useRef(0);
  const heardIds = useRef(new Set<string>());
  /** Chrome pierde el aviso de fin si nadie retiene la locución. */
  const keep = useRef<SpeechSynthesisUtterance | null>(null);
  // Se leen en cada frase: cambiar velocidad o pausa vale desde la siguiente.
  const settings = useRef({ rate, pause, voices });
  useEffect(() => {
    settings.current = { rate, pause, voices };
  }, [rate, pause, voices]);
  const playBtn = useRef<HTMLButtonElement>(null);

  useWakeLock(playing);

  const stop = useCallback(() => {
    run.current++;
    if (supported()) window.speechSynthesis.cancel();
  }, []);
  // Al volver atrás la pantalla puede conservar su estado: que no diga «Pausa» sin sonar.
  useEffect(() => () => { stop(); setPlaying(false); }, [stop]);

  /** Lee un trozo. true si sonó; false si el navegador no pudo o se detuvo. */
  const say = useCallback((text: string, lang: Lang) => new Promise<boolean>((resolve) => {
    const s = settings.current;
    const u = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(s.voices ?? window.speechSynthesis.getVoices(), lang);
    if (voice) u.voice = voice;
    u.lang = voice?.lang.replace("_", "-") ?? (lang === "es" ? "es-419" : "en-US");
    u.rate = s.rate;
    keep.current = u;
    // Si el navegador nunca avisa del final, no se queda esperando para siempre.
    const guard = setTimeout(() => {
      // Solo si sigue siendo la actual: no debe callar a la siguiente.
      if (keep.current === u) window.speechSynthesis.cancel();
      resolve(false);
    }, 6000 + (text.length * 150) / s.rate);
    const end = (ok: boolean) => {
      clearTimeout(guard);
      resolve(ok);
    };
    u.onend = () => end(true);
    u.onerror = () => end(false);
    window.speechSynthesis.speak(u);
  }), []);

  const close = useCallback(() => {
    stop();
    setPlaying(false);
    if (heardIds.current.size > 0) finish({ results: [], items: heardIds.current.size, score: null });
    setHeard(heardIds.current.size);
    setStage("fin");
  }, [finish, stop]);

  const play = useCallback(
    async (from: number, start: Phase = "pregunta") => {
      stop();
      const me = run.current;
      const alive = () => run.current === me;
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      setPlaying(true);
      setMute(false);
      let failures = 0;
      const read = async (text: string, lang: Lang) => {
        let ok = true;
        for (const part of chunkSpeech(text)) {
          if (!alive()) return false;
          ok = (await say(part, lang)) && ok;
        }
        if (!alive()) return false;
        failures = ok ? 0 : failures + 1;
        // Dos lecturas fallidas seguidas: no hay sonido, mejor avisar que pasar tarjetas en silencio.
        if (failures >= 2) {
          stop();
          setPlaying(false);
          setMute(true);
          return false;
        }
        return true;
      };
      for (let i = from; i < cards.length; i++) {
        const c = cards[i];
        setAt(i);
        if (i > from || start === "pregunta") {
          setPhase("pregunta");
          if (!(await read(c.front, c.frontLang))) return;
          setPhase("pausa");
          const until = Date.now() + settings.current.pause * 1000;
          for (let ms = until - Date.now(); ms > 0; ms = until - Date.now()) {
            setLeft(Math.ceil(ms / 1000));
            await wait(Math.min(200, ms));
            if (!alive()) return;
          }
        }
        setPhase("respuesta");
        if (!(await read(c.back, c.backLang))) return;
        heardIds.current.add(c.item.id);
        setHeard(heardIds.current.size);
        await wait(GAP_MS);
        if (!alive()) return;
      }
      close();
    },
    [cards, close, say, stop],
  );

  function start() {
    begin();
    heardIds.current = new Set();
    setHeard(0);
    setStage("sonando");
    // Dentro del toque: iPhone solo deja hablar si la primera frase sale de una acción de la persona.
    void play(0);
  }
  function toggle() {
    if (playing) {
      stop();
      setPlaying(false);
    } else void play(at, phase === "respuesta" ? "respuesta" : "pregunta");
  }
  useEffect(() => {
    if (stage === "sonando") playBtn.current?.focus();
  }, [stage]);

  if (!can) {
    return <EmptyState title="Este navegador no puede leer en voz alta">Prueba con Chrome, Edge o Safari actualizados. Tus tarjetas siguen disponibles en Flashcards.</EmptyState>;
  }
  if (all.length === 0) {
    return (
      <EmptyState title="Aún no hay tarjetas para escuchar" action={<Link href={`/estudio/${courseId}/flashcards`} className={btnSecondary}>Ir a flashcards</Link>}>
        {excluded > 0 ? "Las que tienes llevan fórmulas o código que no se entienden al oírlos." : "Crea flashcards y vuelve a esta técnica."}
      </EmptyState>
    );
  }

  const adjust = (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <label className="flex items-center gap-2">
        Tiempo para responder
        <select value={pause} onChange={(e) => setPause(Number(e.target.value))} className={`${field} w-auto`}>
          {PAUSES.map((p) => <option key={p} value={p}>{p} s</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2">
        Velocidad
        <select value={rate} onChange={(e) => setRate(Number(e.target.value))} className={`${field} w-auto`}>
          {RATES.map((r) => <option key={r} value={r}>{r === 1 ? "Normal" : `${r}×`}</option>)}
        </select>
      </label>
    </div>
  );
  const needs = new Set(cards.flatMap((c) => [c.frontLang, c.backLang]));
  const lacks = voices?.length ? [...needs].filter((l) => !pickVoice(voices, l)) : [];

  if (stage === "inicio") {
    return (
      <div className="flex flex-col items-start gap-5">
        <label className="flex items-center gap-2">
          Tarjetas
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${field} w-auto`}>
            {COUNTS.filter((c, i) => i === 0 || all.length > COUNTS[i - 1]).map((c) => <option key={c} value={c}>{Math.min(c, all.length)}</option>)}
            {all.length > COUNTS[COUNTS.length - 1] && <option value={all.length}>Todas ({all.length})</option>}
          </select>
        </label>
        {adjust}
        {voices?.length === 0 && <p role="status" className={warning}>Tu equipo no informa de ninguna voz instalada. Puedes probar; si no suena, instala una voz en español en los ajustes de texto a voz del sistema.</p>}
        {lacks.length > 0 && (
          <p role="status" className={warning}>No encontramos una voz en {lacks.map((l) => (l === "es" ? "español" : "inglés")).join(" ni en ")}: se leerá con otra y puede sonar mal. Puedes instalar una en los ajustes de texto a voz del sistema.</p>
        )}
        <button type="button" className={btnPrimary} onClick={start}>Escuchar</button>
        <div className={`flex max-w-prose flex-col gap-1.5 text-sm ${muted}`}>
          <p>Empieza por las tarjetas que tienes menos firmes.{excluded > 0 && ` ${excluded === 1 ? "Queda fuera 1 tarjeta" : `Quedan fuera ${excluded} tarjetas`} con fórmulas o código que no se entienden al oírlos.`}</p>
          <p>Deja la pantalla encendida: muchos celulares callan la voz al bloquearse.</p>
        </div>
      </div>
    );
  }

  if (stage === "fin") {
    return (
      <SessionEnd title={heard === 0 ? "No escuchaste ninguna completa" : heard === 1 ? "Escuchaste 1 tarjeta" : `Escuchaste ${heard} tarjetas`} courseId={courseId} failed={failed} onRetry={retry} onAgain={start} again="Escuchar otra vez">
        <p className="max-w-prose">El audio no cambia tu calendario. Las que te costaron, repásalas en Flashcards para que vuelvan cuando toque.</p>
      </SessionEnd>
    );
  }

  const c = cards[at];
  const big = "min-h-16 px-4";
  return (
    <section aria-label="Reproductor" className={`${card} flex flex-col gap-6 p-5 sm:p-7`}>
      <div className="flex flex-col gap-2">
        <p className={`text-sm font-semibold tabular-nums ${muted}`}>Tarjeta {at + 1} de {cards.length}</p>
        <ProgressBar value={at + 1} max={cards.length} label="Tarjetas escuchadas" />
      </div>
      <div className="flex min-h-56 flex-col gap-4">
        <h3 className="font-serif text-2xl leading-snug font-semibold"><RichText text={c.item.front} /></h3>
        {phase === "pausa" && (
          <p className="flex items-baseline gap-3">
            <span role="timer" aria-label="Segundos para responder" className="text-4xl font-bold tabular-nums">{left}</span>
            Responde en voz alta
          </p>
        )}
        {phase === "respuesta" && (
          <div className="flex flex-col gap-3">
            <p className="font-serif text-xl"><RichText text={c.item.back ?? ""} /></p>
            <SourceNote source={c.item.source && !("deleted" in c.item.source) ? { ...c.item.source, quote: null } : c.item.source} courseId={courseId} />
          </div>
        )}
      </div>
      {mute && <p role="alert" className={warning}>No salió ningún sonido. Revisa el volumen y que tu equipo tenga una voz instalada, y pulsa Seguir.</p>}
      <div className="flex flex-col gap-3">
        <button ref={playBtn} type="button" className={`${btnPrimary} min-h-20 text-xl`} onClick={toggle}>{playing ? "Pausa" : "Seguir"}</button>
        <div className="grid grid-cols-3 gap-3">
          <button type="button" className={`${btnSecondary} ${big}`} disabled={at === 0} onClick={() => void play(at - 1)}>Anterior</button>
          <button type="button" className={`${btnSecondary} ${big}`} onClick={() => void play(at)}>Repetir</button>
          <button type="button" className={`${btnSecondary} ${big}`} onClick={() => (at + 1 < cards.length ? void play(at + 1) : close())}>{at + 1 < cards.length ? "Siguiente" : "Terminar"}</button>
        </div>
      </div>
      {adjust}
      {at + 1 < cards.length && <button type="button" className={`${btnSecondary} self-start`} onClick={close}>Terminar aquí</button>}
    </section>
  );
}
