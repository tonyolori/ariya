/** A visitor asked for more than their allowance, or the whole site has used up its own. */
export class LimitError extends Error {
  override readonly name = "LimitError";

  constructor(
    message: string,
    /** `site`: a limit shared by every visitor, so waiting an hour may not help. */
    readonly scope: "visitor" | "site" = "visitor",
  ) {
    super(message);
  }
}
