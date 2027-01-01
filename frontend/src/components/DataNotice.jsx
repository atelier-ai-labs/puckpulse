import { useEffect, useState } from "react";
import { API_BASE } from "../config.js";

const CHECK_EVERY_MS = 10 * 60 * 1000;

// Only there while the database is down (GET /data-status): the pages then
// show the last numbers the API has, and this says how old they are. Live
// scores come straight from the NHL, so they keep working.
function DataNotice() {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const check = () =>
      fetch(`${API_BASE}/data-status`)
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => { if (!cancelled && body?.database) setStatus(body); })
        .catch(() => {}); // the API itself is unreachable: each page already says so
    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (status?.database !== "down") return null;
  const from = status.data_from
    ? new Date(status.data_from).toLocaleDateString("en-US", { month: "long", day: "numeric" })
    : null;
  return (
    <p className="data-notice" role="status">
      <strong>{from ? `Stats are from ${from}.` : "Some stats are missing right now."}</strong>{" "}
      Our database is taking a break. Scores are still live, but picks can&apos;t be saved until it&apos;s back.
    </p>
  );
}

export default DataNotice;
