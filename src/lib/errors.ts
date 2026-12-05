export type ErrorKind = 'validation' | 'not_found' | 'storage' | 'import' | 'unknown';

/** An error whose message is safe and useful to show to the user. */
export class AppError extends Error {
  constructor(
    message: string,
    public kind: ErrorKind = 'unknown',
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** Converts any thrown value into a message for the UI, mapping common IndexedDB failures. */
export function toUserMessage(err: unknown): string {
  if (err instanceof AppError) return err.message;
  const name = (err as { name?: string })?.name;
  if (name === 'QuotaExceededError') return 'Your browser is out of storage for IRONLOG. Export a backup, then remove old progress photos.';
  if (name === 'InvalidStateError' || name === 'DatabaseClosedError') return 'The local database is unavailable. Private browsing can block storage; try a normal window.';
  if (name === 'VersionError') return 'This data was created by a newer version of IRONLOG. Reload the page to update.';
  if (err instanceof Error && err.message) return `Something went wrong: ${err.message}`;
  return 'Something went wrong. Try again.';
}

export function reportError(err: unknown, context?: string) {
  // Local only: nothing is sent anywhere.
  console.error(`[ironlog]${context ? ` ${context}:` : ''}`, err);
}
