/**
 * The opening of the app: the letter with the dressed hand in it, once per cold start. It begins on whichever screen is
 * drawn first (the session gate, or Welcome itself) and carries on if the first hands over to the second.
 */
let startedAt: number | null = null;

/** The cloth is laid and the hand is there. The gate waits for this much before it moves on. */
export const LAID_MS = 1400;
/** On Welcome the hand then makes room for the words. */
export const WORDS_MS = 2500;

/** Marks the start. Returns how long ago the opening began: 0 the first time. */
export function beginOpening(): number {
  startedAt ??= Date.now();
  return Date.now() - startedAt;
}

let over = false;
/** The app was opened on another screen (a link, a reload in the browser): there is no opening to come back to. */
export const skipOpening = () => {
  startedAt ??= 0;
  over = true;
};
/** The gate has let someone through: from now on waiting is shown by the ordinary loader. */
export const endOpening = () => {
  over = true;
};
export const isOpening = () => !over;
