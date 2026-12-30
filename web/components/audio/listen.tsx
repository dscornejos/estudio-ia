"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RichText } from "@/components/practice/rich-text";
import { btnPrimary, btnSecondary, card, EmptyState, field, muted, warning } from "@/components/study-ui";
import { SessionBar } from "@/components/techniques/session";
import { isIos } from "@/lib/platform";
import { chunkSpeech, pickVoice, type Lang, type Spoken } from "@/lib/study/speech";
import { Pocket } from "./pocket";
import { canSpeak, useCanSpeak, useVoices, useWakeLock } from "./use-device";

const PAUSES = [3, 5, 8, 12];
const RATES = [0.8, 1, 1.2, 1.5];
const COUNTS = [10, 20, 40];
/** Silencio entre una tarjeta y la siguiente. */
const GAP_MS = 1500;

type Phase = "pregunta" | "pausa" | "respuesta";

/** Una tarjeta para escuchar: lo que se ve (front, back) y lo que se dice (say). */
export type ListenCard = { id: string; front: string; back: string; say: Spoken; source?: ReactNode };

export type ListenProps = {
  cards: ListenCard[];
  /** Cuántas quedaron fuera por no poder leerse. */
  excluded: number;
  courseId: string;
  onStart?: () => void;
  /** Al terminar, con cuántas se escucharon enteras. */
  onFinish?: (heard: number) => void;
  end: (heard: number, again: () => void) => ReactNode;
};

/** Reproductor: pregunta, silencio para responder en voz alta y respuesta, con las voces del equipo. */
export function Listen({ cards: all, excluded, courseId, onStart, onFinish, end: ending }: ListenProps) {
  const can = useCanSpeak();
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
  const [interrupted, setInterrupted] = useState(false);
  const [pocket, setPocket] = useState(false);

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

  // En pausa o sin sonido no se retiene la pantalla: en el bolsillo gastaría batería sin que se note.
  const noLock = useWakeLock(playing);

  const stop = useCallback(() => {
    run.current++;
    if (canSpeak()) window.speechSynthesis.cancel();
  }, []);
  // Al volver atrás la pantalla puede conservar su estado: que no diga «Pausa» sin sonar.
  useEffect(() => () => { stop(); setPlaying(false); setPocket(false); }, [stop]);

  /** Lee un trozo. true si sonó; false si el navegador no pudo o se detuvo. */
  const say = useCallback((text: string, lang: Lang) => new Promise<boolean>((resolve) => {
    const s = settings.current;
    const u = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(s.voices ?? window.speechSynthesis.getVoices(), lang, !navigator.onLine);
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
    onFinish?.(heardIds.current.size);
    setHeard(heardIds.current.size);
    setStage("fin");
  }, [onFinish, stop]);

  const play = useCallback(
    async (from: number, start: Phase = "pregunta") => {
      stop();
      const me = run.current;
      const alive = () => run.current === me;
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      setPlaying(true);
      setMute(false);
      setInterrupted(false);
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
          if (!(await read(c.say.front, c.say.frontLang))) return;
          setPhase("pausa");
          const until = Date.now() + settings.current.pause * 1000;
          for (let ms = until - Date.now(); ms > 0; ms = until - Date.now()) {
            setLeft(Math.ceil(ms / 1000));
            await wait(Math.min(200, ms));
            if (!alive()) return;
          }
        }
        setPhase("respuesta");
        if (!(await read(c.say.back, c.say.backLang))) return;
        heardIds.current.add(c.id);
        setHeard(heardIds.current.size);
        await wait(GAP_MS);
        if (!alive()) return;
      }
      close();
    },
    [cards, close, say, stop],
  );

  function start() {
    onStart?.();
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
  // En iPhone la voz se corta al bloquear o cambiar de app, y a veces queda muda al volver: se pausa antes
  // y se sigue con un toque. En computadora y Android suele seguir sonando, así que no se toca.
  useEffect(() => {
    if (!playing || !isIos(navigator.userAgent, navigator.maxTouchPoints)) return;
    const hide = () => {
      if (document.visibilityState !== "hidden") return;
      stop();
      setPlaying(false);
      setPocket(false);
      setInterrupted(true);
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [playing, stop]);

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
  const needs = new Set(cards.flatMap((c) => [c.say.frontLang, c.say.backLang]));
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
          <p><strong>Con la pantalla bloqueada no suena en iPhone</strong>, y en otros celulares puede cortarse. Para llevarlo en el bolsillo usa «Modo bolsillo»: pantalla en negro, encendida y sin toques accidentales.</p>
          <p>Si no oyes nada, sube el volumen y quita el modo silencio.</p>
        </div>
      </div>
    );
  }

  if (stage === "fin") {
    return (
      <>
        {/* start solo se llama al tocar «Escuchar otra vez», nunca al dibujar. */}
        {/* eslint-disable-next-line react-hooks/refs */}
        {ending(heard, start)}
        {/* En el bolsillo la pantalla sigue tapada: si no, quedarían botones a un roce. */}
        {pocket && <Pocket status="Terminó el repaso" warn={false} done onExit={() => setPocket(false)} />}
      </>
    );
  }

  const c = cards[at];
  const big = "min-h-16 px-4";
  return (
    <div className="flex flex-col gap-4">
    <SessionBar at={at + 1} total={cards.length} what="Tarjeta" courseId={courseId} onExit={close} exitLabel="Terminar" />
    <section aria-label="Reproductor" className={`${card} flex flex-col gap-6 p-5 sm:p-7`}>
      <div className="flex min-h-56 flex-col gap-4">
        <h3 className="font-serif text-2xl leading-snug font-semibold"><RichText text={c.front} /></h3>
        {phase === "pausa" && (
          <p className="flex items-baseline gap-3">
            <span role="timer" aria-label="Segundos para responder" className="text-4xl font-bold tabular-nums">{left}</span>
            Responde en voz alta
          </p>
        )}
        {phase === "respuesta" && (
          <div className="flex flex-col gap-3">
            <p className="font-serif text-xl"><RichText text={c.back} /></p>
            {c.source}
          </div>
        )}
      </div>
      {mute && <p role="alert" className={warning}>No salió ningún sonido. Revisa el volumen, quita el modo silencio y comprueba que haya una voz instalada; luego pulsa Seguir.</p>}
      {interrupted && <p role="status" className={warning}>Se pausó porque la pantalla se bloqueó o saliste de la app. Pulsa Seguir; si no suena, recarga la página.</p>}
      <div className="flex flex-col gap-3">
        <button ref={playBtn} type="button" className={`${btnPrimary} min-h-20 text-xl`} onClick={toggle}>{playing ? "Pausa" : "Seguir"}</button>
        <div className="grid grid-cols-3 gap-3">
          <button type="button" className={`${btnSecondary} ${big}`} disabled={at === 0} onClick={() => void play(at - 1)}>Anterior</button>
          <button type="button" className={`${btnSecondary} ${big}`} onClick={() => void play(at)}>Repetir</button>
          <button type="button" className={`${btnSecondary} ${big}`} onClick={() => (at + 1 < cards.length ? void play(at + 1) : close())}>{at + 1 < cards.length ? "Siguiente" : "Terminar"}</button>
        </div>
        <button type="button" className={`${btnSecondary} ${big}`} disabled={!playing} onClick={() => setPocket(true)}>Modo bolsillo</button>
      </div>
      {noLock && <p role="status" className={warning}>Este equipo no deja mantener la pantalla encendida: cambia el bloqueo automático para que no corte la voz.</p>}
      {adjust}
    </section>
    {pocket && <Pocket status={`Tarjeta ${at + 1} de ${cards.length} · ${playing ? "sonando" : "en pausa, no hay sonido"}`} warn={noLock} onExit={() => setPocket(false)} />}
    </div>
  );
}
