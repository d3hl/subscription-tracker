export function startScheduler(
  check: () => Promise<unknown>,
  intervalMs = 3_600_000,
): { stop(): void } {
  const tick = (): void => {
    void check().catch(() => {});
  };

  tick();
  const timer = setInterval(tick, intervalMs);
  return {
    stop(): void {
      clearInterval(timer);
    },
  };
}
