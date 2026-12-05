export const writerExtensionMinimum = 20;
export const writerExtensionMaximum = 14 * 24 * 60;

export const writerExtensionOptions = [
  [writerExtensionMinimum, "20 minutes"],
  [30, "30 minutes"],
  [45, "45 minutes"],
  [60, "1 hour"],
  [90, "1 hour 30 minutes"],
  [120, "2 hours"],
  [180, "3 hours"],
  [240, "4 hours"],
  [360, "6 hours"],
  [480, "8 hours"],
  [720, "12 hours"],
  [1440, "1 day"],
  [2880, "2 days"],
  [4320, "3 days"],
  [5760, "4 days"],
  [7200, "5 days"],
  [10080, "7 days"],
  [14400, "10 days"],
  [writerExtensionMaximum, "14 days"],
] as const;

export function extendWriterDeadline(
  currentDeadline: Date,
  now: Date,
  minutes: number,
) {
  return new Date(
    Math.max(currentDeadline.getTime(), now.getTime()) + minutes * 60_000,
  );
}
