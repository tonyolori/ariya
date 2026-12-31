/**
 * One action at a time. Controls that wait on the server stay focusable (aria-disabled, not
 * disabled), so a second press or a double Enter reaches the handler; this is what ignores it.
 * Keep one in a ref: `useRef(inFlight())`.
 */
export type InFlight = {
  readonly busy: boolean;
  /** Runs `action` unless one is already running; false when it was ignored. */
  run(action: () => Promise<unknown>): Promise<boolean>;
};

export function inFlight(): InFlight {
  let busy = false;
  return {
    get busy() {
      return busy;
    },
    async run(action) {
      if (busy) return false;
      busy = true;
      try {
        await action();
        return true;
      } finally {
        busy = false;
      }
    },
  };
}
