import { useCallback, useEffect, useRef, useState } from "react";
import { playSound, unlockAudio } from "./game/audio";
import { createGame, flap, GameEvent, H, Phase, update, W } from "./game/engine";
import { render } from "./game/render";

const STEP = 1 / 120;
const BEST_KEY = "flappy-best";

function loadBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

const MEDALS = [
  { min: 40, name: "Platinum", color: "from-slate-100 to-cyan-300" },
  { min: 30, name: "Gold", color: "from-yellow-200 to-amber-500" },
  { min: 20, name: "Silver", color: "from-gray-100 to-gray-400" },
  { min: 10, name: "Bronze", color: "from-orange-300 to-amber-800" },
];

const outlined = { textShadow: "3px 3px 0 #3b2a1a, -2px -2px 0 #3b2a1a, 2px -2px 0 #3b2a1a, -2px 2px 0 #3b2a1a" };

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const game = useRef(createGame());
  const pausedRef = useRef(false);
  const mutedRef = useRef(false);
  const overAt = useRef(0);
  const bestRef = useRef(loadBest());

  const [phase, setPhase] = useState<Phase>("ready");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(bestRef.current);
  const [newBest, setNewBest] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);

  const handleEvents = useCallback((events: GameEvent[]) => {
    for (const e of events) {
      if (!mutedRef.current) playSound(e);
      if (e === "over") {
        overAt.current = performance.now();
        const s = game.current.score;
        if (s > bestRef.current) {
          bestRef.current = s;
          setBest(s);
          setNewBest(true);
          try {
            localStorage.setItem(BEST_KEY, String(s));
          } catch {
            // Storage unavailable: best score lasts for this session only.
          }
        }
      }
    }
    setPhase(game.current.phase);
    setScore(game.current.score);
  }, []);

  const setPause = useCallback((value: boolean) => {
    const next = value && game.current.phase === "playing";
    pausedRef.current = next;
    setPaused(next);
  }, []);

  const restart = useCallback(() => {
    game.current = createGame();
    setNewBest(false);
    handleEvents([]);
  }, [handleEvents]);

  const action = useCallback(() => {
    unlockAudio();
    if (pausedRef.current) return setPause(false);
    if (game.current.phase === "over") {
      // Short delay so a late tap doesn't skip the score screen.
      if (performance.now() - overAt.current > 500) restart();
      return;
    }
    handleEvents(flap(game.current));
  }, [handleEvents, restart, setPause]);

  // Main loop with a fixed physics timestep.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let frame = 0;
    let last = performance.now();
    let acc = 0;

    const loop = (now: number) => {
      acc += Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      while (acc >= STEP) {
        if (!pausedRef.current) {
          const events = update(game.current, STEP);
          if (events.length) handleEvents(events);
        }
        acc -= STEP;
      }
      const scale = Math.max(1, (canvas.clientWidth / W) * window.devicePixelRatio);
      const width = Math.round(W * scale);
      if (canvas.width !== width) {
        canvas.width = width;
        canvas.height = Math.round(H * scale);
      }
      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      render(ctx, game.current);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [handleEvents]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["Space", "ArrowUp", "KeyW", "Enter"].includes(e.code)) {
        // Let focused buttons handle Space/Enter themselves.
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        if (!e.repeat) action();
      } else if (e.code === "KeyP" || e.code === "Escape") {
        setPause(!pausedRef.current);
      }
    };
    const onHide = () => setPause(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onHide);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [action, setPause]);

  const medal = MEDALS.find((m) => score >= m.min);
  const iconButton =
    "rounded-lg border-2 border-[#3b2a1a] bg-white/90 px-3 py-1 text-sm font-bold text-[#3b2a1a] hover:bg-white";

  return (
    <main className="flex h-dvh flex-col items-center justify-center overflow-hidden bg-slate-900 font-mono select-none">
      <div
        className="relative touch-none overflow-hidden shadow-2xl sm:rounded-2xl"
        style={{ width: `min(100vw, ${(W / H) * 100}dvh, 480px)`, aspectRatio: `${W} / ${H}` }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button") || e.button !== 0) return;
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
          action();
        }}
      >
        <canvas ref={canvasRef} className="block h-full w-full" aria-label="Flappy Bird game" />

        <div className="absolute top-3 right-3 flex gap-2">
          {phase === "playing" && (
            <button
              className={iconButton}
              onClick={(e) => {
                e.currentTarget.blur();
                setPause(!paused);
              }}
            >
              {paused ? "Resume" : "Pause"}
            </button>
          )}
          <button
            className={iconButton}
            onClick={(e) => {
              e.currentTarget.blur();
              mutedRef.current = !muted;
              setMuted(!muted);
            }}
          >
            Sound: {muted ? "Off" : "On"}
          </button>
        </div>

        {(phase === "playing" || phase === "dying") && (
          <div className="pointer-events-none absolute inset-x-0 top-16 text-center text-6xl font-black text-white" style={outlined}>
            {score}
          </div>
        )}

        {phase === "ready" && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center text-center text-white">
            <h1 className="mt-24 text-5xl font-black text-yellow-300" style={outlined}>
              Flappy Bird
            </h1>
            <p className="mt-52 animate-pulse text-xl font-bold" style={outlined}>
              Tap or press Space
            </p>
            <p className="mt-3 text-sm font-bold" style={outlined}>
              P to pause · Best: {best}
            </p>
          </div>
        )}

        {paused && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/40 text-white">
            <p className="text-5xl font-black" style={outlined}>Paused</p>
            <p className="font-bold">Tap or press Space to resume</p>
          </div>
        )}

        {phase === "over" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5">
            <h2 className="text-5xl font-black text-orange-400" style={outlined}>
              Game Over
            </h2>
            <div className="flex w-72 items-center justify-between rounded-xl border-4 border-[#3b2a1a] bg-[#ded895] p-5 text-[#3b2a1a]">
              <div className="flex w-24 flex-col items-center gap-1">
                <div
                  className={`flex h-16 w-16 items-center justify-center rounded-full border-4 border-[#3b2a1a]/60 text-2xl ${
                    medal ? `bg-gradient-to-br ${medal.color}` : "border-dashed"
                  }`}
                >
                  {medal ? "★" : ""}
                </div>
                <span className="text-xs font-bold">{medal?.name ?? "No medal"}</span>
              </div>
              <div className="text-right font-black">
                <p className="text-xs">SCORE</p>
                <p className="text-3xl">{score}</p>
                <p className="mt-1 text-xs">
                  {newBest && <span className="mr-1 rounded bg-red-600 px-1 text-white">NEW</span>}
                  BEST
                </p>
                <p className="text-3xl">{best}</p>
              </div>
            </div>
            <button
              className="rounded-xl border-4 border-[#3b2a1a] bg-orange-500 px-8 py-3 text-xl font-black text-white shadow-[0_4px_0_#3b2a1a] active:translate-y-1 active:shadow-none"
              onClick={(e) => {
                e.currentTarget.blur();
                restart();
              }}
            >
              Play Again
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
