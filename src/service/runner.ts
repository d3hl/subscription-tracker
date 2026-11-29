import type { Repo } from '../db/repo.js';
import { todayLocal } from '../domain/dates.js';
import { planActions } from '../domain/plan.js';
import type { Notifier } from './notifier.js';

export interface CheckResult {
  sent: number;
  failed: number;
  skippedQuietHours: boolean;
}

export function createChecker(deps: {
  repo: Repo;
  notify: Notifier;
  now: () => Date;
  log?: (msg: string) => void;
}): () => Promise<CheckResult> {
  const run = async (): Promise<CheckResult> => {
    const now = deps.now();
    const hour = now.getHours();
    if (hour < 9 || hour >= 21) {
      return { sent: 0, failed: 0, skippedQuietHours: true };
    }

    const today = todayLocal(now);
    const symbol = deps.repo.getSettings().currencySymbol;
    let sent = 0;
    let failed = 0;

    for (const sub of deps.repo.list()) {
      const actions = planActions(
        sub,
        today,
        (dueDate) => deps.repo.wasSent(sub.id, dueDate),
        symbol,
      );

      for (const action of actions) {
        if (action.kind === 'notify') {
          try {
            await deps.notify(action.title, action.body);
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            deps.log?.(
              `notification for ${sub.name} failed: ${message}`,
            );
            failed += 1;
            break;
          }

          deps.repo.recordSent(sub.id, action.dueDate, now.toISOString());
          sent += 1;
        } else if (action.kind === 'roll') {
          deps.repo.setNextDate(sub.id, action.nextDate);
        } else if (action.kind === 'activate') {
          deps.repo.activate(sub.id, action.nextDate);
        } else {
          deps.repo.setStatus(sub.id, 'expired');
        }
      }
    }

    return { sent, failed, skippedQuietHours: false };
  };

  let inFlight: Promise<CheckResult> | undefined;
  return () => {
    if (inFlight) {
      return inFlight;
    }
    inFlight = run().finally(() => {
      inFlight = undefined;
    });
    return inFlight;
  };
}
