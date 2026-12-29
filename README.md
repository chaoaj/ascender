# ascender

[Production url](https://chaoaj.github.io/ascender)

Ascender is a solo dice game made with p5.js 2.4. This is the game in this [Tabletop Family reel](https://www.facebook.com/reel/1520603382273758)

Roll two dice, make a two-digit number (2 and 6 can be 26 or 62) and put it in any of 16 slots. When every slot is full, you score the length of your longest climb: slots in a row, in slot order, where each number is greater than the one before.

```
1  5   9  13
2  6  10  14
3  7  11  15
4  8  12  16
```

## Run it

Open `index.html` in a browser. There is nothing to build or install.

## High score

The best game on each device is kept in a cookie named `ascender-high-score`, with its date, slots and dice. A copy in localStorage covers browsers that ignore cookies when the file is opened from a folder. Nothing is sent anywhere.

## Files

| File | What it holds |
| --- | --- |
| `game.js` | The rules and scoring, with no drawing code |
| `sketch.js` | The p5.js drawing, turns, keyboard and focus |
| `results.js` | Share text, copying, and the high score cookie |
| `style.css` | Layout and every color, for light and dark mode |
| `index.html` | The page, the rules text and the dialogs |
| `lib/`, `fonts/` | p5.js (LGPL 2.1) and Atkinson Hyperlegible Next (OFL) |
