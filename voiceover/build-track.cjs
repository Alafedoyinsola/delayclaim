// Places each shot's clip at its start time on one silent timeline and writes a single WAV.
//   node voiceover/build-track.cjs        -> voiceover/delayclaim-voiceover.wav
const fs = require("fs");
const path = require("path");
const dir = __dirname;
const shots = JSON.parse(fs.readFileSync(path.join(dir, "script.json"), "utf8"));

function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString("ascii", 0, 4) !== "RIFF") throw new Error(`${file} is not a WAV`);
  let o = 12, fmt = null, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString("ascii", o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === "fmt ") fmt = { channels: b.readUInt16LE(o + 10), rate: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === "data") data = b.subarray(o + 8, o + 8 + size);
    o += 8 + size + (size % 2);
  }
  return { ...fmt, data };
}

const clips = shots.map((s) => ({ ...s, wav: readWav(path.join(dir, "clips", `shot${String(s.shot).padStart(2, "0")}.wav`)) }));
const { channels, rate, bits } = clips[0].wav;
const bytesPerSec = rate * channels * (bits / 8);
const total = Math.max(...shots.map((s) => s.start + s.length));
const out = Buffer.alloc(Math.ceil(total * bytesPerSec));

let ok = true;
for (const c of clips) {
  if (c.wav.rate !== rate || c.wav.channels !== channels || c.wav.bits !== bits) throw new Error("clip formats differ");
  const secs = c.wav.data.length / bytesPerSec;
  const fits = secs <= c.length;
  if (!fits) ok = false;
  console.log(`shot ${String(c.shot).padStart(2)} @ ${String(c.start).padStart(3)}s  voice ${secs.toFixed(1).padStart(4)}s / slot ${c.length}s  ${fits ? "ok" : "TOO LONG"}`);
  const at = Math.round(c.start * bytesPerSec) & ~((bits / 8) * channels - 1);
  c.wav.data.copy(out, at, 0, Math.min(c.wav.data.length, out.length - at));
}

const header = Buffer.alloc(44);
header.write("RIFF", 0); header.writeUInt32LE(36 + out.length, 4); header.write("WAVE", 8);
header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(channels, 22);
header.writeUInt32LE(rate, 24); header.writeUInt32LE(bytesPerSec, 28); header.writeUInt16LE(channels * (bits / 8), 32); header.writeUInt16LE(bits, 34);
header.write("data", 36); header.writeUInt32LE(out.length, 40);
const file = path.join(dir, "delayclaim-voiceover.wav");
fs.writeFileSync(file, Buffer.concat([header, out]));
console.log(`\n${ok ? "All clips fit." : "Some clips are too long."} Wrote ${path.basename(file)}: ${total}s, ${rate} Hz, ${bits}-bit, ${channels} ch`);
process.exit(ok ? 0 : 1);
