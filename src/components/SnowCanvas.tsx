import { useEffect, useRef } from "react";

interface Snowflake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  wobble: number;
  wobbleSpeed: number;
  opacity: number;
}

interface SnowCanvasProps {
  enabled: boolean;
  burstKey: number;
  onFlakeAccumulate: () => void;
}

export function SnowCanvas({ enabled, burstKey, onFlakeAccumulate }: SnowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const flakesRef = useRef<Snowflake[]>([]);
  const lastAccumulateRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const w = window.innerWidth;
    for (let i = 0; i < 22; i += 1) {
      flakesRef.current.push({
        x: Math.random() * w,
        y: -10 - Math.random() * 140,
        r: 2.2 + Math.random() * 3.4,
        vy: 1.6 + Math.random() * 2.1,
        vx: (Math.random() - 0.5) * 1.4,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.02 + Math.random() * 0.03,
        opacity: 0.72 + Math.random() * 0.28,
      });
    }
  }, [burstKey, enabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!enabled || prefersReduced) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const seed = () => {
      const count = Math.min(72, Math.max(36, Math.round(width / 22)));
      flakesRef.current = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.8 + Math.random() * 2.8,
        vy: 0.55 + Math.random() * 1.05,
        vx: (Math.random() - 0.5) * 0.35,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.012 + Math.random() * 0.02,
        opacity: 0.65 + Math.random() * 0.32,
      }));
    };

    resize();
    seed();
    window.addEventListener("resize", resize);

    let rafId = 0;

    const draw = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const flakes = flakesRef.current;
      const baseLimit = Math.min(82, Math.max(40, Math.round(width / 20)));

      for (let i = flakes.length - 1; i >= 0; i -= 1) {
        const f = flakes[i];
        f.wobble += f.wobbleSpeed;
        f.x += f.vx + Math.sin(f.wobble) * 0.45;
        f.y += f.vy;

        if (f.x < -10) {
          f.x = width + 10;
        } else if (f.x > width + 10) {
          f.x = -10;
        }

        if (f.y > height + 10) {
          if (flakes.length > baseLimit) {
            flakes.splice(i, 1);
            continue;
          }
          f.y = -8;
          f.x = Math.random() * width;
          if (time - lastAccumulateRef.current > 2400) {
            lastAccumulateRef.current = time;
            onFlakeAccumulate();
          }
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.opacity})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(110, 134, 162, ${f.opacity * 0.48})`;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [enabled, onFlakeAccumulate]);

  if (!enabled) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 h-full w-full"
    />
  );
}
