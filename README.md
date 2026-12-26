# Droidbeat

See how much CPU, memory and GPU any Android app is using, live, from your computer.

Plug in a phone, pick an app, and watch it as you use it. It works with any installed app, including
release builds. You don't need root, the app's source code, or anything installed on the phone.

![Droidbeat showing live CPU, memory and smoothness for an app, then comparing two recordings](docs/demo.gif)

*Shown with sample data.*

## Download

| System | File |
|---|---|
| **Mac** (Apple silicon and Intel, macOS 14.5 or newer) | [Droidbeat-mac.dmg](../../releases/latest/download/Droidbeat-mac.dmg) |
| **Windows** (64-bit) | [Droidbeat-windows-setup.exe](../../releases/latest/download/Droidbeat-windows-setup.exe) |

Then [turn on USB debugging](#connect-your-phone) on your phone and plug it in.

The downloads aren't signed with a paid developer certificate, so your computer will warn you the first time:

- **Mac:** open the `.dmg`, drag Droidbeat to Applications, and open it. When macOS blocks it, go to
  **System Settings > Privacy & Security** and click **Open Anyway**.
- **Windows:** if SmartScreen appears, click **More info**, then **Run anyway**.

If you'd rather not, you can [build it yourself](#build-it).

## What it shows

| | |
|---|---|
| **Whole phone** | CPU, memory, GPU use and GPU memory |
| **App CPU** | The app's share of the whole phone, so 100% means every core is busy |
| **App memory** | Live total, 20-second average, and a split into Java, native, graphics, code and other |
| **Smoothness** | The share of frames that were late, and the time 95% of frames stayed within |

Apps are grouped into on screen, in background and not running.

**Record and compare:** press Record, use the app, then press Stop to get averages, peaks and graphs.
Pick two recordings to see them side by side, for example before and after a fix.

## Requirements

- macOS 14.5 or newer, or Windows. Windows support is new and hasn't been tried with a real phone yet.
- An Android phone or emulator with USB debugging on

Droidbeat talks to the phone through `adb`, a free tool from Google. If you have Android Studio, it uses that
copy. If you don't have `adb`, click **Set up** when Droidbeat opens and it downloads it from Google for you.

## Connect your phone

1. On the phone, open **Settings > About phone** and tap **Build number** seven times.
2. In **Developer options**, turn on **USB debugging**.
3. Plug the phone in with a cable that carries data, and tap **Allow** when the phone asks.

## Build it

Install [Node.js](https://nodejs.org), [Rust](https://rustup.rs) and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system. Then, in this folder:

```sh
npm install
npm run tauri build
```

The finished app is in `src-tauri/target/release/bundle`: a `.dmg` on Mac, an installer on Windows.

To run it while you change the code, use `npm run tauri dev`.

## How it works

Droidbeat runs read-only `adb` commands about once a second and works out the numbers on your computer.

```
Phone  <-- adb -->  Rust: runs commands, reads the output  -->  React: graphs and recordings
```

| Number | Where it comes from |
|---|---|
| CPU | The change between two readings of `/proc/stat` and `/proc/<pid>/stat` |
| Phone memory | `/proc/meminfo` |
| App memory | `dumpsys meminfo`, using PSS, which splits shared memory fairly between apps |
| GPU memory | `dumpsys gpu --gpumem` |
| GPU use | The graphics driver's own counters, on phones that share them |
| Smoothness | The change between two readings of `dumpsys gfxinfo` |
| On screen | `dumpsys activity activities` |

The code is split like this:

- `src-tauri/src/adb.rs` finds and runs `adb`
- `src-tauri/src/setup.rs` downloads `adb` if you ask it to
- `src-tauri/src/parse.rs` turns command output into numbers, with tests
- `src-tauri/src/monitor.rs` combines them into each reading
- `src/` is the interface

## Privacy and security

- Nothing is uploaded. There are no accounts, analytics or update checks.
- It goes online only if you click **Set up**, to download `adb` from Google.
- It only reads from the phone. It doesn't install, change or delete anything there.
- Recordings stay on your computer, in the app's own storage, until you delete them.
- App names are checked before they're used in a command on the phone.
- The interface can't load anything from the internet, and can only call the app's own commands.

USB debugging gives any computer you approve wide access to your phone. Only allow computers you trust,
and turn it off when you're done.

## Good to know

- **Closed apps can still use memory.** Android often keeps them ready in the background.
- **Games and Flutter apps** draw in a way Android's late-frame count doesn't cover, so Smoothness stays
  empty or incomplete for them.
- **React Native apps:** Smoothness covers drawing, not a busy JavaScript thread.
- **GPU numbers** depend on the phone. Many don't share them.
- **Measuring has a small cost.** The commands use a little of the phone's CPU, so compare recordings made
  the same way.

## Tests

```sh
cd src-tauri
cargo test
```

With a phone connected, this also checks real readings:

```sh
cargo test live -- --ignored --nocapture
```

## Built with

[Tauri](https://tauri.app), Rust, React and TypeScript.

## Licence

[MIT](LICENSE)
