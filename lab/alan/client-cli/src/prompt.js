const KEY_ENTER_LF = "\n";
const KEY_ENTER_CR = "\r";
const KEY_CTRL_D = String.fromCharCode(4);
const KEY_CTRL_C = String.fromCharCode(3);
const KEY_BACKSPACE = String.fromCharCode(127);
const KEY_BACKSPACE_ALT = "\b";

// Piped (non-TTY) stdin has no line-editing/echo to worry about, but a
// single chunk can contain more lines than the current prompt needs (e.g.
// `printf 'a\nb\nc\n' | canknowpy ...` for scripted/automated use, which this
// dev tool explicitly needs to support). Leftover bytes must persist across
// calls in a module-level buffer instead of being dropped - a fresh
// readline.Interface per call (the previous implementation) discards
// whatever it has buffered internally when closed, silently losing queued
// answers and hanging the next prompt forever.
let pipeBuffer = "";

function readLineFromPipe() {
  return new Promise((resolve) => {
    const consumeIfReady = () => {
      const newlineIndex = pipeBuffer.indexOf("\n");
      if (newlineIndex === -1) return false;

      let line = pipeBuffer.slice(0, newlineIndex);
      pipeBuffer = pipeBuffer.slice(newlineIndex + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);

      resolve(line);
      return true;
    };

    if (consumeIfReady()) return;

    const onData = (chunk) => {
      pipeBuffer += chunk;
      if (consumeIfReady()) {
        process.stdin.removeListener("data", onData);
      }
    };

    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", onData);
  });
}

// Interactive TTY read, one raw character at a time, so password fields can
// be masked ("*" instead of the real character) while plain-text fields
// still get normal live echo and backspace handling.
function readLineFromTty(mask) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    let value = "";

    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    const cleanup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
    };

    const onData = (char) => {
      switch (char) {
        case KEY_ENTER_LF:
        case KEY_ENTER_CR:
        case KEY_CTRL_D:
          cleanup();
          process.stdout.write("\n");
          resolve(value);
          break;
        case KEY_CTRL_C:
          cleanup();
          process.stdout.write("\n");
          reject(new Error("Cancelled"));
          break;
        case KEY_BACKSPACE:
        case KEY_BACKSPACE_ALT:
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
          break;
        default:
          value += char;
          process.stdout.write(mask ? "*" : char);
          break;
      }
    };

    stdin.on("data", onData);
  });
}

function prompt(query, { mask = false } = {}) {
  process.stdout.write(query);

  if (!process.stdin.isTTY) {
    return readLineFromPipe();
  }

  return readLineFromTty(mask);
}

function promptText(query) {
  return prompt(query).then((value) => value.trim());
}

function promptPassword(query) {
  return prompt(query, { mask: true });
}

module.exports = { promptText, promptPassword };
