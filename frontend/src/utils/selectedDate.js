// The day the fan last chose on Scores, kept for the session so the desktop
// scoreboard rail follows it across tabs. null = today.
let selected = null;

export const getSelectedDate = () => selected;
export const setSelectedDate = (date) => { selected = date || null; };
