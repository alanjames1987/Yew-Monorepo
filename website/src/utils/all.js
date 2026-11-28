/** */
export const getFormattedDate = (date) =>
  date
    ? new Date(date).toLocaleDateString("en-us", {
        year: "numeric",
        month: "short",
        day: "numeric",
        // Post dates are written as plain days (2026-11-28), which parse as
        // UTC midnight. Format in UTC so they don't shift a day back.
        timeZone: "UTC",
      })
    : "";
