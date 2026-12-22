// Dates as people in South Africa read them ("22 Dec 2026, 20:38"), in South African time, whatever
// language or time zone the browser or server uses.
const DATE = { day: "numeric", month: "short", year: "numeric" } as const;
const TIME = { hour: "2-digit", minute: "2-digit", hour12: false } as const;
const ZONE = { timeZone: "Africa/Johannesburg" } as const;

export function formatSaDate(value: string | number | Date) {
  return new Date(value).toLocaleDateString("en-GB", { ...DATE, ...ZONE });
}

export function formatSaDateTime(value: string | number | Date) {
  return new Date(value).toLocaleString("en-GB", { ...DATE, ...TIME, ...ZONE });
}
