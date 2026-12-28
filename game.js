/*
 * Ascender: the rules.
 * No drawing and no page code in here, so the rules are easy to read,
 * change and test on their own. sketch.js does everything you can see.
 */
const Ascender = {
  SLOT_COUNT: 16,
  ROWS: 4, // slots are numbered down each column, four to a column

  rollDie() {
    return Math.floor(Math.random() * 6) + 1;
  },

  // A roll of 2 and 6 can be written as 26 or 62.
  // A double, such as 4 and 4, can only be 44.
  numbersFrom(a, b) {
    return a === b ? [a * 11] : [a * 10 + b, b * 10 + a];
  },

  emptySlots() {
    return new Array(Ascender.SLOT_COUNT).fill(null);
  },

  // How slot i joins to slot i + 1:
  //   "open"   one of them is still empty
  //   "climb"  the next number is greater
  //   "break"  the next number is equal or smaller
  linkAfter(slots, i) {
    const here = slots[i];
    const next = slots[i + 1];
    if (here == null || next == null) return "open";
    return next > here ? "climb" : "break";
  },

  // The longest run of neighbouring slots where every number is greater
  // than the one before it. Its length is the score.
  // If two runs tie, the first one is returned.
  longestClimb(slots) {
    let best = { start: 0, length: 0 };
    let start = 0;
    let length = 0;
    for (let i = 0; i < slots.length; i++) {
      if (slots[i] == null) {
        length = 0;
        continue;
      }
      if (length > 0 && slots[i] > slots[i - 1]) {
        length++;
      } else {
        start = i;
        length = 1;
      }
      if (length > best.length) best = { start, length };
    }
    return best;
  },

  filledCount(slots) {
    return slots.filter((n) => n != null).length;
  },
};

// Lets Node load this file for testing. Browsers skip it.
if (typeof module !== "undefined") module.exports = Ascender;
