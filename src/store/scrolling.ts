// Whether a page is scrolling: the phone's mini player folds into a disc out of the way while it does, and opens
// again once the page has rested a moment.
import { signal } from "nsh";

const REST_MS = 700;

const moving = signal(false);
let timer: ReturnType<typeof setTimeout> | undefined;

export const isScrolling = () => moving();

/** A scroll event from a page: keeps it moving until it rests. */
export function noteScroll() {
  if (!moving()) moving.set(true);
  clearTimeout(timer);
  timer = setTimeout(() => moving.set(false), REST_MS);
}
