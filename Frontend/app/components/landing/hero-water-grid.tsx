"use client";

import { useEffect, useRef } from "react";

type Ripple = {
  x: number;
  y: number;
  startedAt: number;
};

type TrailPoint = {
  x: number;
  y: number;
  startedAt: number;
};

type HoverPoint = {
  x: number;
  y: number;
  startedAt: number;
};

const GRID_GAP = 32;
const RIPPLE_DURATION = 1400;
const TRAIL_DURATION = 520;
const HOVER_DURATION = 800;
const MAX_RIPPLES = 7;
const MAX_TRAIL_POINTS = 24;

function useReducedMotion() {
  const reducedMotion = useRef(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => {
      reducedMotion.current = mediaQuery.matches;
    };

    updatePreference();
    mediaQuery.addEventListener("change", updatePreference);
    return () => mediaQuery.removeEventListener("change", updatePreference);
  }, []);

  return reducedMotion;
}

export function HeroWaterGrid() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const hero = canvas?.closest<HTMLElement>("[data-hero-water]");
    const context = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !hero || !context) return;

    const ripples: Ripple[] = [];
    const trail: TrailPoint[] = [];
    const accent = getComputedStyle(hero).getPropertyValue("--primary").trim();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    let hoverPoint: HoverPoint | null = null;
    let width = 0;
    let height = 0;
    let frame = 0;
    let pointerDown = false;
    let lastTrailPoint: TrailPoint | null = null;
    let visible = true;

    const resize = () => {
      const bounds = hero.getBoundingClientRect();
      width = bounds.width;
      height = bounds.height;
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      draw(performance.now());
    };

    const getPoint = (event: PointerEvent) => {
      const bounds = hero.getBoundingClientRect();
      return {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
      };
    };

    const addRipple = (x: number, y: number, now: number) => {
      ripples.push({ x, y, startedAt: now });
      if (ripples.length > MAX_RIPPLES) ripples.shift();
      requestDraw();
    };

    const draw = (now: number) => {
      if (width <= 0 || height <= 0) return;
      context.clearRect(0, 0, width, height);

      const activeRipples = ripples.filter(
        (ripple) => now - ripple.startedAt < RIPPLE_DURATION
      );
      ripples.splice(0, ripples.length, ...activeRipples);
      const activeTrail = trail.filter(
        (point) => now - point.startedAt < TRAIL_DURATION
      );
      trail.splice(0, trail.length, ...activeTrail);
      if (hoverPoint && now - hoverPoint.startedAt >= HOVER_DURATION) {
        hoverPoint = null;
      }

      const displacementAt = (x: number, y: number) => {
        let dx = 0;
        let dy = 0;

        for (const ripple of ripples) {
          const age = (now - ripple.startedAt) / RIPPLE_DURATION;
          const offsetX = x - ripple.x;
          const offsetY = y - ripple.y;
          const distance = Math.hypot(offsetX, offsetY);
          if (distance < 1) continue;

          const waveFront = age * 260;
          const band = Math.exp(-(((distance - waveFront) / 42) ** 2));
          const amount = Math.sin((distance - waveFront) * 0.075) * band * 10;
          dx += (offsetX / distance) * amount;
          dy += (offsetY / distance) * amount;
        }

        for (const point of trail) {
          const age = (now - point.startedAt) / TRAIL_DURATION;
          const offsetX = x - point.x;
          const offsetY = y - point.y;
          const distanceSquared = offsetX * offsetX + offsetY * offsetY;
          const influence = Math.exp(-distanceSquared / 850) * (1 - age);
          dx += offsetX * influence * 0.12;
          dy += offsetY * influence * 0.12;
        }

        if (hoverPoint) {
          const age = (now - hoverPoint.startedAt) / HOVER_DURATION;
          const offsetX = x - hoverPoint.x;
          const offsetY = y - hoverPoint.y;
          const distance = Math.hypot(offsetX, offsetY);
          if (distance > 1) {
            const waveFront = age * 120;
            const band = Math.exp(-(((distance - waveFront) / 30) ** 2));
            const amount =
              Math.sin((distance - waveFront) * 0.09) * band * (1 - age) * 5;
            dx += (offsetX / distance) * amount;
            dy += (offsetY / distance) * amount;
          }
        }

        return { x: x + dx, y: y + dy };
      };

      context.strokeStyle = accent;
      context.lineWidth = 0.7;
      context.globalAlpha = 0.14;

      for (let x = 0; x <= width; x += GRID_GAP) {
        context.beginPath();
        for (let y = 0; y <= height; y += 14) {
          const point = displacementAt(x, y);
          if (y === 0) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
        }
        context.stroke();
      }

      for (let y = 0; y <= height; y += GRID_GAP) {
        context.beginPath();
        for (let x = 0; x <= width; x += 14) {
          const point = displacementAt(x, y);
          if (x === 0) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
        }
        context.stroke();
      }

      context.globalAlpha = 1;
      for (const ripple of ripples) {
        const age = (now - ripple.startedAt) / RIPPLE_DURATION;
        const radius = age * 260;
        context.beginPath();
        context.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2);
        context.strokeStyle = accent;
        context.lineWidth = 1;
        context.globalAlpha = (1 - age) * 0.24;
        context.stroke();
      }

      for (const point of trail) {
        const age = (now - point.startedAt) / TRAIL_DURATION;
        context.beginPath();
        context.arc(point.x, point.y, 3 * (1 - age), 0, Math.PI * 2);
        context.fillStyle = accent;
        context.globalAlpha = (1 - age) * 0.28;
        context.fill();
      }

      if (hoverPoint) {
        const age = (now - hoverPoint.startedAt) / HOVER_DURATION;
        context.beginPath();
        context.arc(hoverPoint.x, hoverPoint.y, age * 54, 0, Math.PI * 2);
        context.strokeStyle = accent;
        context.lineWidth = 0.8;
        context.globalAlpha = (1 - age) * 0.16;
        context.stroke();
      }

      context.globalAlpha = 1;
      if (ripples.length || trail.length || hoverPoint) requestDraw();
    };

    function requestDraw() {
      if (frame || !visible || document.hidden) return;
      frame = requestAnimationFrame((now) => {
        frame = 0;
        draw(now);
      });
    }

    const onPointerDown = (event: PointerEvent) => {
      if (reducedMotion.current || !hero.contains(event.target as Node)) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      pointerDown = true;
      hoverPoint = null;
      const point = getPoint(event);
      lastTrailPoint = { ...point, startedAt: performance.now() };
      addRipple(point.x, point.y, performance.now());
    };

    const onPointerMove = (event: PointerEvent) => {
      if (reducedMotion.current) return;
      if (!pointerDown && event.pointerType === "mouse") {
        if (hero.contains(event.target as Node)) {
          const point = getPoint(event);
          hoverPoint = { ...point, startedAt: performance.now() };
          requestDraw();
        } else if (hoverPoint) {
          hoverPoint = null;
          requestDraw();
        }
        return;
      }
      if (!pointerDown) return;
      const point = getPoint(event);
      const now = performance.now();
      if (
        lastTrailPoint &&
        Math.hypot(point.x - lastTrailPoint.x, point.y - lastTrailPoint.y) > 16
      ) {
        const trailPoint = { ...point, startedAt: now };
        trail.push(trailPoint);
        if (trail.length > MAX_TRAIL_POINTS) trail.shift();
        lastTrailPoint = trailPoint;
        requestDraw();
      }
    };

    const stopPointer = () => {
      pointerDown = false;
      lastTrailPoint = null;
    };

    const visibilityObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) requestDraw();
      else if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    });
    visibilityObserver.observe(hero);

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(hero);
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", stopPointer, { passive: true });
    window.addEventListener("pointercancel", stopPointer, { passive: true });
    document.addEventListener("visibilitychange", requestDraw);
    resize();

    return () => {
      visibilityObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", stopPointer);
      window.removeEventListener("pointercancel", stopPointer);
      document.removeEventListener("visibilitychange", requestDraw);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0"
    />
  );
}
