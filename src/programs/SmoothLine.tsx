import { useEffect, useRef, type ReactNode } from "react";

// How many seconds of typing the speed average remembers. Longer = steadier
// speed, but the line coasts further ahead of the caret when you pause.
const SPEED_MEMORY = 3;
// How strongly the line is pulled back towards the caret. Lower = smoother,
// but the current word drifts further from the centre.
const PULL = 1;
// Once the text is finished, the seconds it takes the line's speed to fade.
const FINISHED_FADE = 0.5;
const STEP = 1 / 240;

// Shows the text on a single line that keeps the caret near the centre. The
// line moves at a long weighted average of the typing speed, nudged towards the
// caret. Only its jerk is ever set, so position, speed and acceleration all
// stay continuous.
function SmoothLine({ children }: { children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let position: number | null = null;
    let velocity = 0;
    let acceleration = 0;
    let averageSpeed = 0;
    let lastTarget = 0;
    let lastTime = performance.now();
    let frame = 0;

    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      const container = containerRef.current;
      const line = lineRef.current;
      if (!container || !line) return;

      const caret = line.querySelector<HTMLElement>(".blinker");
      const target = caret ? caret.offsetLeft : line.scrollWidth;
      // No caret means the text is finished: no more pull, the line just
      // slows to a stop from wherever it is.
      const finished = !caret;

      if (position === null) {
        position = target;
      } else if (finished) {
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        acceleration = 0;
        velocity -= (velocity * dt) / FINISHED_FADE;
        position += velocity * dt;
      } else {
        let moved = target - lastTarget;
        let remaining = Math.min((now - lastTime) / 1000, 0.1);
        while (remaining > 0) {
          const dt = Math.min(STEP, remaining);
          averageSpeed += (moved - averageSpeed * dt) / SPEED_MEMORY;
          moved = 0;
          const jerk =
            PULL ** 3 * (target - position) +
            3 * PULL ** 2 * (averageSpeed - velocity) -
            3 * PULL * acceleration;
          acceleration += jerk * dt;
          velocity += acceleration * dt;
          position += velocity * dt;
          remaining -= dt;
        }
      }
      lastTarget = target;
      lastTime = now;

      line.style.transform = `translateX(${
        container.clientWidth / 2 - position
      }px)`;
    }

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="smooth-line-container" ref={containerRef}>
      <p className="smooth-line" ref={lineRef}>
        {children}
      </p>
    </div>
  );
}

export default SmoothLine;
