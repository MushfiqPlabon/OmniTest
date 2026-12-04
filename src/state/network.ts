import { createSignal } from "solid-js";

const [slowWakeupSeconds, setSlowWakeupSeconds] = createSignal(0);
const [isOnline, setIsOnline] = createSignal(typeof navigator !== "undefined" ? navigator.onLine : true);

export { isOnline, slowWakeupSeconds };

let inFlight = 0;
let delayTimer: ReturnType<typeof setTimeout> | undefined;
let tickTimer: ReturnType<typeof setInterval> | undefined;
let startedAt = 0;

function clearTimers() {
  clearTimeout(delayTimer);
  clearInterval(tickTimer);
  delayTimer = undefined;
  tickTimer = undefined;
  startedAt = 0;
  setSlowWakeupSeconds(0);
}

export function trackFlightStart(): () => void {
  inFlight += 1;
  if (inFlight === 1 && typeof window !== "undefined") {
    startedAt = Date.now();
    delayTimer = setTimeout(() => {
      if (inFlight <= 0) return;
      setSlowWakeupSeconds(Math.max(1, Math.floor((Date.now() - startedAt) / 1000)));
      tickTimer = setInterval(() => {
        setSlowWakeupSeconds(Math.max(1, Math.floor((Date.now() - startedAt) / 1000)));
      }, 1000);
    }, 4000);
  }
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    inFlight = Math.max(0, inFlight - 1);
    if (inFlight === 0) clearTimers();
  };
}

export function bindNetworkStatusListeners(): () => void {
  if (typeof window === "undefined") return () => {};
  const sync = () => setIsOnline(navigator.onLine);
  window.addEventListener("online", sync);
  window.addEventListener("offline", sync);
  return () => {
    window.removeEventListener("online", sync);
    window.removeEventListener("offline", sync);
  };
}
