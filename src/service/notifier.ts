import { spawn } from 'node:child_process';

export type Notifier = (title: string, body: string) => Promise<void>;

export function notifySend(): Notifier {
  return (title, body) =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(
        'notify-send',
        [
          '--urgency=critical',
          '--expire-time=0',
          '--app-name=subtrack',
          title,
          body,
        ],
        { stdio: 'ignore' },
      );

      let settled = false;
      const settle = (finish: () => void): void => {
        if (settled) {
          return;
        }
        settled = true;
        finish();
      };

      child.on('error', (error) => {
        settle(() => reject(error));
      });
      child.on('close', (code) => {
        settle(() => {
          if (code === 0) {
            resolve();
          } else {
            reject(new Error(`notify-send exited with code ${code}`));
          }
        });
      });
    });
}
