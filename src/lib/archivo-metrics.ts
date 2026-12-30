// Archivo at weight 900: advance widths in thousandths of an em, measured in Chromium from the
// font next/font serves, at the narrowest and the normal width. Advances move linearly along the
// wdth axis (checked at 75 and 87.5 within 1 unit), so any width in between is interpolated.
// Unlisted characters count as the widest glyph, so a fit is never too narrow.

export const METRIC_CHARS = "0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ'’-–&,.!?ÉÈÀÁÓÔÇÑÜÖ+";

/** At wdth 62. */
export const ADVANCE_62 = [444, 371, 427, 440, 435, 437, 445, 396, 432, 445, 110, 530, 498, 513, 509, 462, 402, 543, 513, 263, 453, 510, 432, 705, 518, 554, 485, 554, 509, 469, 475, 503, 490, 729, 500, 481, 475, 213, 204, 240, 310, 566, 222, 222, 266, 424, 462, 462, 530, 530, 554, 554, 513, 518, 503, 554, 528];

/** At wdth 100. */
export const ADVANCE_100 = [667, 667, 667, 667, 667, 667, 667, 667, 667, 667, 180, 778, 778, 778, 778, 722, 667, 833, 833, 369, 667, 833, 667, 972, 833, 833, 722, 833, 778, 722, 722, 833, 778, 1000, 778, 778, 722, 278, 278, 333, 500, 889, 333, 333, 333, 611, 722, 722, 778, 778, 833, 833, 778, 833, 833, 833, 660];
