import { useEffect, useState } from 'react';

export interface Playback {
  time: number;
  playing: boolean;
  seek: (t: number) => void;
  controls: React.ReactNode;
}

/** Time cursor plus play, pause, step, next-event and reset controls. */
export function usePlayback(
  end: number,
  eventTimes: number[],
  showTime: (t: number) => string = (t) => `t = ${t}`,
): Playback {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(3);
  const now = Math.min(time, end);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTime((t) => Math.min(end, t + 1)), 1000 / speed);
    return () => clearInterval(id);
  }, [playing, speed, end]);
  const running = playing && now < end;

  const seek = (t: number) => {
    setPlaying(false);
    setTime(t);
  };
  const next = eventTimes.find((t) => t > now);
  const controls = (
    <div className="row playback" role="group" aria-label="Playback">
      <button
        className="primary"
        onClick={() => {
          if (now >= end) setTime(0);
          setPlaying(!running);
        }}
      >
        {running ? 'Pause' : 'Play'}
      </button>
      <button disabled={now >= end} onClick={() => seek(now + 1)}>
        Step +1
      </button>
      {eventTimes.length > 0 && (
        <button disabled={next === undefined} onClick={() => seek(next!)}>
          Next event
        </button>
      )}
      <button onClick={() => seek(0)}>Reset</button>
      <label className="row">
        Speed
        <input
          type="range"
          min={1}
          max={12}
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          aria-valuetext={`${speed} time units per second`}
        />
      </label>
      <output className="time-now">{showTime(now)}</output>
    </div>
  );
  return { time: now, playing: running, seek, controls };
}
