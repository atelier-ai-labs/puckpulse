import { isValidISODate } from "./dates.js";

// The day the fan last chose on Scores, kept for the session so the desktop
// scoreboard rail follows it across tabs. null = today.
let selected = null;

export const setSelectedDate = (date) => { selected = date || null; };

// The day the shell follows: the Scores day in the URL, else the day the open
// game was reached from, else today.
export function scheduleDate(location) {
  const fromSearch = (search) => {
    const value = new URLSearchParams(search).get("date");
    return isValidISODate(value) ? value : null;
  };
  if (location.pathname === "/") return fromSearch(location.search);
  const from = location.state?.from;
  if (typeof from === "string" && from.startsWith("/?")) return fromSearch(from.slice(1));
  return selected;
}

export function tabDestination(section, location) {
  if (section.key !== "scores") return section.to;
  const date = scheduleDate(location);
  return date ? `/?date=${date}` : section.to;
}
