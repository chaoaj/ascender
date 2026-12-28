/*
 * Ascender: finished games.
 * Turns a finished game into shareable text, copies it, and remembers the
 * high score on this device.
 *
 * A result looks like this:
 *   {
 *     date:  "2026-12-28T13:30:00.000Z",  when the last slot was filled
 *     slots: [12, 24, 31, ...],           the 16 numbers, slot 1 to slot 16
 *     rolls: [[2, 1], [4, 2], ...],       the 16 rolls, in the order rolled
 *   }
 * The score is not stored, because the slots already tell us what it is.
 */

// ---------- Describing a result ----------

function scoreOf(result) {
  return result ? Ascender.longestClimb(result.slots).length : 0;
}

function formatDate(result, options) {
  return new Intl.DateTimeFormat("en-US", options).format(new Date(result.date));
}

// Label and value pairs. The email text and the high score window both use
// these, so they always say the same thing.
function resultDetails(result) {
  const climb = Ascender.longestClimb(result.slots);
  const end = climb.start + climb.length;
  const details = [
    ["Score", `${climb.length} of ${Ascender.SLOT_COUNT}`],
    ["Date", formatDate(result, { dateStyle: "full", timeStyle: "short" })],
    [
      climb.length === 1 ? `Longest climb, slot ${end}` : `Longest climb, slots ${climb.start + 1} to ${end}`,
      result.slots.slice(climb.start, end).join(", "),
    ],
  ];
  for (let i = 0; i < Ascender.SLOT_COUNT; i += Ascender.ROWS) {
    details.push([`Slots ${i + 1} to ${i + Ascender.ROWS}`, result.slots.slice(i, i + Ascender.ROWS).join(", ")]);
  }
  details.push(["Dice in the order rolled", result.rolls.map((roll) => roll.join("-")).join(", ")]);
  return details;
}

// Plain text with no columns to line up, so it reads well in any email font
// and with a screen reader.
function resultText(result) {
  const lines = ["Ascender dice game"];
  for (const [label, value] of resultDetails(result)) lines.push(`${label}: ${value}`);
  if (location.protocol.startsWith("http")) lines.push(`Play: ${location.origin}${location.pathname}`);
  return lines.join("\n");
}

// ---------- Copying ----------

// Resolves to true if the text reached the clipboard.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false; // blocked by the browser, or the page is not on https
  }
}

// ---------- High score ----------

// Kept in a cookie. A copy goes in localStorage because some browsers ignore
// cookies when index.html is opened straight from a folder.
const HighScore = {
  NAME: "ascender-high-score",
  MAX_AGE: 60 * 60 * 24 * 400, // 400 days, the longest browsers allow

  load() {
    const result = HighScore.parse(HighScore.readCookie()) || HighScore.parse(HighScore.readBackup());
    if (result) HighScore.save(result); // each visit restarts the 400 days
    return result;
  },

  // Pass null to forget the high score.
  save(result) {
    const value = result ? encodeURIComponent(JSON.stringify(result)) : "";
    const age = result ? HighScore.MAX_AGE : 0;
    // Limit the cookie to this game's folder, so other games on the same
    // site never see it.
    const folder = location.pathname.replace(/[^/]*$/, "");
    const secure = location.protocol === "https:" ? "; Secure" : "";
    try {
      document.cookie = `${HighScore.NAME}=${value}; Max-Age=${age}; Path=${folder}; SameSite=Lax${secure}`;
    } catch { /* cookies are blocked */ }
    try {
      if (result) localStorage.setItem(HighScore.NAME, value);
      else localStorage.removeItem(HighScore.NAME);
    } catch { /* storage is blocked */ }
  },

  readCookie() {
    try {
      const pair = document.cookie.split("; ").find((c) => c.startsWith(HighScore.NAME + "="));
      return pair ? pair.slice(HighScore.NAME.length + 1) : null;
    } catch {
      return null;
    }
  },

  readBackup() {
    try {
      return localStorage.getItem(HighScore.NAME);
    } catch {
      return null;
    }
  },

  // Saved values can be damaged or edited, so check before trusting them.
  parse(value) {
    try {
      const result = JSON.parse(decodeURIComponent(value));
      const isDie = (n) => Number.isInteger(n) && n >= 1 && n <= 6;
      const isNumber = (n) => Number.isInteger(n) && isDie(Math.floor(n / 10)) && isDie(n % 10);
      const ok = !Number.isNaN(Date.parse(result.date))
        && result.slots.length === Ascender.SLOT_COUNT && result.slots.every(isNumber)
        && result.rolls.length === Ascender.SLOT_COUNT
        && result.rolls.every((roll) => roll.length === 2 && roll.every(isDie));
      return ok ? result : null;
    } catch {
      return null;
    }
  },
};
