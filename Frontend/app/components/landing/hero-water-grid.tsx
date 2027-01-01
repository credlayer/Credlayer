"use client";

import { useEffect, useRef } from "react";
import {
  addPressure,
  createWaterField,
  resetWaterField,
  sampleWater,
  stepWater,
  type WaterField,
  type WaterSample,
} from "./water-simulation";

type TimedPoint = {
  x: number;
  y: number;
  time: number;
};

const CELL_SIZE = 12;
const GRID_GAP = 32;
const LINE_SAMPLE_STEP = 10;
const MAX_PIXEL_RATIO = 1.5;
const STEP_INTERVAL = 1000 / 60;
const STILL_THRESHOLD = 0.003;
const GRID_ALPHA = 0.16;
const GRID_BEND = 42;
const WAKE_RADIUS = 2.4;
const SPLASH_RADIUS = 3.2;
const CLICK_DEPTH = 1.5;
const TOUCH_DEPTH = 1.3;
const CREST_GAIN = 3.6;
const CREST_CURVE = 1.35;
const CREST_PAINT_ALPHA = 0.5;
const MAX_EVENT_GAP = 64;
const IDLE_GAP = 120;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function parseColor(value: string): [number, number, number] | null {
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits =
      hex[1].length === 3
        ? hex[1].replace(/./g, (digit) => digit + digit)
        : hex[1];
    const parsed = Number.parseInt(digits, 16);
    return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255];
  }
  const rgb = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

function resolvePrimaryColor(
  hero: HTMLElement,
  context: CanvasRenderingContext2D
): [number, number, number] {
  const fallback: [number, number, number] = [6, 182, 212];
  const raw = getComputedStyle(hero).getPropertyValue("--primary").trim();
  if (!raw) return fallback;
  // Let the canvas normalise whatever colour syntax the theme uses.
  context.fillStyle = "#010203";
  context.fillStyle = raw;
  const normalized = String(context.fillStyle);
  if (normalized.toLowerCase() === "#010203") return fallback;
  return parseColor(normalized) ?? fallback;
}

function wakeStrength(speed: number) {
  return clamp(speed * 0.09, 0.015, 0.4);
}

export function HeroWaterGrid() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const hero = canvas?.closest<HTMLElement>("[data-hero-water]");
    const context = canvas?.getContext("2d");
    if (!canvas || !hero || !context) return;

    const glow = document.createElement("canvas");
    const glowContext = glow.getContext("2d");
    const [primaryRed, primaryGreen, primaryBlue] = resolvePrimaryColor(
      hero,
      context
    );
    const primaryStroke = `rgb(${primaryRed}, ${primaryGreen}, ${primaryBlue})`;

    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    let reduced = reducedQuery.matches;
    let field: WaterField | null = null;
    let glowImage: ImageData | null = null;
    let width = 0;
    let height = 0;
    let frame = 0;
    let visible = true;
    let lastStepAt = 0;
    let accumulated = 0;
    let lastPeak = 0;
    let lastMouse: TimedPoint | null = null;
    let penDown = false;
    const touches = new Map<number, TimedPoint>();
    const sample: WaterSample = { height: 0, slopeX: 0, slopeY: 0 };

    const paintCrests = (source: WaterField) => {
      if (!glowContext || !glowImage) return;
      const data = glowImage.data;
      const heights = source.current;
      for (let i = 0, offset = 0; i < heights.length; i += 1, offset += 4) {
        const height = heights[i];
        if (height > 0) {
          const scaled = height * CREST_GAIN;
          const alpha = (scaled >= 1 ? 1 : Math.pow(scaled, CREST_CURVE)) * 255;
          data[offset] = primaryRed;
          data[offset + 1] = primaryGreen;
          data[offset + 2] = primaryBlue;
          data[offset + 3] = alpha > 255 ? 255 : alpha;
        } else {
          data[offset + 3] = 0;
        }
      }
      glowContext.putImageData(glowImage, 0, 0);
      context.save();
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "low";
      context.globalAlpha = CREST_PAINT_ALPHA;
      context.drawImage(glow, 0, 0, width, height);
      context.restore();
    };

    const paintGrid = (source: WaterField | null) => {
      context.strokeStyle = primaryStroke;
      context.lineWidth = 0.75;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.globalAlpha = GRID_ALPHA;
      context.beginPath();

      const trace = (
        fixedX: number,
        fixedY: number,
        end: number,
        vertical: boolean
      ) => {
        let first = true;
        for (let position = 0; ; position += LINE_SAMPLE_STEP) {
          const point = Math.min(position, end);
          const x = vertical ? fixedX : point;
          const y = vertical ? point : fixedY;
          let px = x;
          let py = y;
          if (source) {
            sampleWater(
              source,
              x / CELL_SIZE - 0.5,
              y / CELL_SIZE - 0.5,
              sample
            );
            px = x + sample.slopeX * GRID_BEND;
            py = y + sample.slopeY * GRID_BEND;
          }
          if (first) {
            context.moveTo(px, py);
            first = false;
          } else {
            context.lineTo(px, py);
          }
          if (point >= end) break;
        }
      };

      for (let x = 0; x <= width; x += GRID_GAP) trace(x, 0, height, true);
      for (let y = 0; y <= height; y += GRID_GAP) trace(0, y, width, false);

      context.stroke();
      context.globalAlpha = 1;
    };

    const draw = () => {
      if (width <= 0 || height <= 0) return;
      context.clearRect(0, 0, width, height);
      if (!field) return;
      paintCrests(field);
      paintGrid(field);
    };

    const drawStill = () => {
      if (width <= 0 || height <= 0) return;
      context.clearRect(0, 0, width, height);
      paintGrid(null);
    };

    const stopFrame = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      lastStepAt = 0;
      accumulated = 0;
    };

    const requestFrame = () => {
      if (frame || reduced || !visible || document.hidden) return;
      frame = requestAnimationFrame(loop);
    };

    const loop = (now: number) => {
      frame = 0;
      if (reduced || !visible || document.hidden || !field) return;
      if (!lastStepAt) {
        lastStepAt = now;
        accumulated = STEP_INTERVAL;
      } else {
        accumulated += Math.min(now - lastStepAt, 50);
        lastStepAt = now;
      }
      let stepped = false;
      let steps = 0;
      while (accumulated >= STEP_INTERVAL && steps < 2) {
        lastPeak = stepWater(field);
        accumulated -= STEP_INTERVAL;
        steps += 1;
        stepped = true;
      }
      draw();
      if (!stepped || lastPeak > STILL_THRESHOLD) requestFrame();
      else stopFrame();
    };

    const locate = (clientX: number, clientY: number) => {
      const bounds = hero.getBoundingClientRect();
      const x = clientX - bounds.left;
      const y = clientY - bounds.top;
      return {
        x,
        y,
        inside: x >= 0 && y >= 0 && x <= bounds.width && y <= bounds.height,
      };
    };

    const stampWake = (
      fromX: number,
      fromY: number,
      toX: number,
      toY: number,
      strength: number
    ) => {
      if (!field) return;
      const distance = Math.hypot(toX - fromX, toY - fromY);
      if (distance < 1) return;
      const spacing = WAKE_RADIUS * CELL_SIZE * 0.45;
      const stamps = clamp(Math.round(distance / spacing), 1, 24);
      for (let i = 1; i <= stamps; i += 1) {
        const ratio = i / stamps;
        const x = fromX + (toX - fromX) * ratio;
        const y = fromY + (toY - fromY) * ratio;
        addPressure(
          field,
          x / CELL_SIZE - 0.5,
          y / CELL_SIZE - 0.5,
          WAKE_RADIUS,
          strength
        );
      }
      requestFrame();
    };

    const splashAt = (x: number, y: number, depth: number) => {
      if (!field) return;
      addPressure(
        field,
        x / CELL_SIZE - 0.5,
        y / CELL_SIZE - 0.5,
        SPLASH_RADIUS,
        depth
      );
      requestFrame();
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (reduced || event.pointerType === "touch") return;
      if (event.pointerType === "pen" && !penDown) return;
      const now = performance.now();
      const point = locate(event.clientX, event.clientY);
      if (!point.inside) {
        lastMouse = null;
        return;
      }
      const previous = lastMouse;
      lastMouse = { x: point.x, y: point.y, time: now };
      if (!previous || now - previous.time > IDLE_GAP) return;
      const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
      if (distance < 1.2) return;
      const elapsed = clamp(now - previous.time, 4, MAX_EVENT_GAP);
      stampWake(
        previous.x,
        previous.y,
        point.x,
        point.y,
        wakeStrength(distance / elapsed)
      );
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (reduced || event.pointerType === "touch" || event.button !== 0)
        return;
      const point = locate(event.clientX, event.clientY);
      if (!point.inside) return;
      if (event.pointerType === "pen") penDown = true;
      lastMouse = { x: point.x, y: point.y, time: performance.now() };
      splashAt(point.x, point.y, CLICK_DEPTH);
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (event.pointerType === "pen") penDown = false;
    };

    // Touch listeners stay passive so vertical scrolling is never blocked, and
    // touchmove keeps firing while the browser owns the gesture, so the wake
    // continues even after scrolling takes over.
    const handleTouchStart = (event: TouchEvent) => {
      if (reduced) return;
      const now = performance.now();
      for (let index = 0; index < event.changedTouches.length; index += 1) {
        const touch = event.changedTouches[index];
        const point = locate(touch.clientX, touch.clientY);
        if (!point.inside) continue;
        touches.set(touch.identifier, { x: point.x, y: point.y, time: now });
        splashAt(point.x, point.y, TOUCH_DEPTH);
      }
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (reduced) return;
      const now = performance.now();
      for (let index = 0; index < event.changedTouches.length; index += 1) {
        const touch = event.changedTouches[index];
        const previous = touches.get(touch.identifier);
        if (!previous) continue;
        const point = locate(touch.clientX, touch.clientY);
        if (!point.inside) {
          touches.delete(touch.identifier);
          continue;
        }
        const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
        if (distance < 1.2) continue;
        const elapsed = clamp(now - previous.time, 4, MAX_EVENT_GAP);
        touches.set(touch.identifier, { x: point.x, y: point.y, time: now });
        stampWake(
          previous.x,
          previous.y,
          point.x,
          point.y,
          wakeStrength(distance / elapsed)
        );
      }
    };

    const handleTouchEnd = (event: TouchEvent) => {
      for (let index = 0; index < event.changedTouches.length; index += 1) {
        touches.delete(event.changedTouches[index].identifier);
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) stopFrame();
      else requestFrame();
    };

    const handleReducedMotionChange = () => {
      reduced = reducedQuery.matches;
      if (reduced) {
        stopFrame();
        lastMouse = null;
        penDown = false;
        touches.clear();
        if (field) resetWaterField(field);
        drawStill();
      } else {
        requestFrame();
      }
    };

    const resize = () => {
      const bounds = hero.getBoundingClientRect();
      const nextWidth = bounds.width;
      const nextHeight = bounds.height;
      const backingWidth = Math.max(1, Math.round(nextWidth * pixelRatio));
      const backingHeight = Math.max(1, Math.round(nextHeight * pixelRatio));
      if (
        nextWidth === width &&
        nextHeight === height &&
        canvas.width === backingWidth &&
        canvas.height === backingHeight
      ) {
        return;
      }

      width = nextWidth;
      height = nextHeight;
      canvas.width = backingWidth;
      canvas.height = backingHeight;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(
        backingWidth / Math.max(1, width),
        0,
        0,
        backingHeight / Math.max(1, height),
        0,
        0
      );

      const cols = Math.max(4, Math.ceil(width / CELL_SIZE));
      const rows = Math.max(4, Math.ceil(height / CELL_SIZE));
      if (!field || field.cols !== cols || field.rows !== rows) {
        field = createWaterField(cols, rows);
        glow.width = cols;
        glow.height = rows;
        glowImage = glowContext
          ? glowContext.createImageData(cols, rows)
          : null;
      } else {
        resetWaterField(field);
      }
      lastMouse = null;
      penDown = false;
      touches.clear();
      lastPeak = 0;
      stopFrame();
      if (reduced) drawStill();
      else draw();
    };

    const intersectionObserver = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) requestFrame();
      else stopFrame();
    });
    const resizeObserver = new ResizeObserver(resize);

    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    window.addEventListener("pointerdown", handlePointerDown, {
      passive: true,
    });
    window.addEventListener("pointerup", handlePointerUp, { passive: true });
    window.addEventListener("pointercancel", handlePointerUp, {
      passive: true,
    });
    hero.addEventListener("touchstart", handleTouchStart, { passive: true });
    hero.addEventListener("touchmove", handleTouchMove, { passive: true });
    hero.addEventListener("touchend", handleTouchEnd, { passive: true });
    hero.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    reducedQuery.addEventListener("change", handleReducedMotionChange);
    intersectionObserver.observe(hero);
    resizeObserver.observe(hero);
    resize();

    return () => {
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      hero.removeEventListener("touchstart", handleTouchStart);
      hero.removeEventListener("touchmove", handleTouchMove);
      hero.removeEventListener("touchend", handleTouchEnd);
      hero.removeEventListener("touchcancel", handleTouchEnd);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      reducedQuery.removeEventListener("change", handleReducedMotionChange);
      stopFrame();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0"
    />
  );
}
