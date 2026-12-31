/**
 * Set by a sample tap or a search the visitor submits, and read once by the results as they
 * mount: they scroll to their heading and take focus, so the line of what Ariya understood is
 * the first thing seen. A results page opened from a link keeps the page's own start.
 */
let pending = false;

export function focusResultsNext(): void {
  pending = true;
}

export function takeFocusResults(): boolean {
  const take = pending;
  pending = false;
  return take;
}
