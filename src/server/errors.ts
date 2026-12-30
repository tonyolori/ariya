/** A visitor asked for more than their allowance. */
export class LimitError extends Error {
  override readonly name = "LimitError";
}
