# Competitive benchmark on a Mac (step by step)

**Goal:** find out, with receiver-side evidence, whether Chrome, Brave and DuckDuckGo let a typed (unsubmitted) email or phone number reach unintended receivers, which Form Guard blocks, and whether legitimate functions still work.

**Status:** the pilot (newsletter and phone, 3 runs) was run on 2 December 2026 on a MacBook Air M1; results and caveats are in [`browser-benchmark-2026-12-02.md`](browser-benchmark-2026-12-02.md). The one-command scripts are `bench/mac/pilot.sh`, `run-automated.sh` and `ddg-run.sh`; DuckDuckGo cleanup was verified afterwards (hosts file restored, test CA absent from the System and login keychains and Java's trust store). The full matrix on competitor browsers has not been run.

Time needed: about 15 minutes of setup, 60–90 minutes unattended (Chrome/Brave), and 45–120 minutes hands-on (DuckDuckGo).

---

## 0. Install the tools (once)

Open **Terminal** and run:

```bash
# Homebrew (skip if `brew --version` already works)
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

brew install node@22 mkcert git
echo 'export PATH="/opt/homebrew/opt/node@22/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
node --version          # must print v22.18 or newer
python3 --version       # if macOS asks to install developer tools, accept
```

Get the code and install it:

```bash
cd ~ && git clone https://github.com/rashmi09-sys/form-guard.git && cd form-guard
npm ci
npm test                # should end with "# fail 0"
```

Write down the exact browser versions from **Chrome → About Google Chrome**, **Brave → About Brave** and **DuckDuckGo → About DuckDuckGo**.

## 1. Chrome, Brave and Chromium + Form Guard (automated)

**1a. Prepare the Brave profiles (once, about 5 minutes):**

```bash
./bench/mac/prepare-brave.sh
```

Follow the on-screen steps. Brave opens twice. The first time, wait 2 minutes for its blocklists, check `brave://components`, screenshot `brave://settings/shields` (Standard) and quit. The second time, set **Aggressive**, take a screenshot and quit.

**1b. Run everything (about 60–90 minutes; leave the Mac plugged in and don't use it):**

```bash
./bench/mac/run-automated.sh
```

This runs every scenario 10 times (set `RUNS` and `SCENARIOS` to run fewer) in each of:

- Chrome (default)
- Brave Standard
- Brave Aggressive
- Chrome for Testing without protection
- Chrome for Testing **with Form Guard**

Chrome and both Brave runs open **visible** browser windows (don't touch them while they run); the two Chrome for Testing runs are headless. Each run uses a fresh throw-away profile. Hostnames are mapped inside each browser process, so `/etc/hosts` isn't touched.

For a quicker first look, use `RUNS=3 ./bench/mac/run-automated.sh` (about 25 minutes).

**Known-tracker check:** scenario `newsletter/S4` sends to `connect.facebook.net`. If a blocklist browser delivers S4 in every run, don't treat its column as invalid automatically. Check list readiness independently (for Brave, the `brave://components` versions recorded during preparation) and whether S4 is representative for that browser's list: DuckDuckGo, for example, blocks only specific `facebook.net` paths. A delivery may be a real gap. `comparison.md` prints a reminder when this happens.

## 2. DuckDuckGo for macOS (manual, because it can't be automated)

DuckDuckGo has no command-line profile or host-mapping options, so this is the only part that temporarily changes system settings. One script does the setup, runs an unprivileged test server, and restores everything:

```bash
./bench/mac/ddg-run.sh
```

What it does, in order:

1. Registers cleanup **before** any change, so success, an error or Ctrl-C all restore the Mac.
2. Backs up `/etc/hosts` (refuses to overwrite an existing backup) and adds one marked block of Leak Lab hostnames, including `connect.facebook.net`. It asks for your password.
3. Creates a **dedicated, experiment-only** test certificate authority in `.tmp/leaklab-ca` (never your default mkcert CA), records its fingerprint and trusts it.
4. Starts the Leak Lab server **without root** on port **8443**; every lab URL carries `:8443`. (This changes how some blocklists match: see the DuckDuckGo S4 note in `browser-benchmark-2026-12-02.md`.)
5. Opens DuckDuckGo at `https://lab.test:8443/manual`.

In DuckDuckGo: keep protections at their defaults, enter the browser label shown in Terminal (for example `duckduckgo-macos-1.218.0-default`), then for each scenario click **Start a new run**, open the scenario page, follow the on-screen steps (enter the shown value; don't accept Duck Address autofill), close the tab and click **Record result**. The pilot did 3 runs each of `newsletter` and `phone`. Press Enter in Terminal when done.

On exit the script packages the results to `~/Desktop/mac-pilot-ddg.zip` and runs `bench/mac/teardown.sh`, which removes the hosts block and checks the file against the backup, removes trust for the test CA, **verifies by fingerprint** that it is gone from the System keychain, the login keychain and Java's trust store, and only then deletes the CA's private key. If anything can't be verified it keeps the files and prints exact removal commands. Manual recovery at any time: `./bench/mac/teardown.sh`.

## 3. Send back

The whole `results/<date>-mac/` folder (or commit and push it), the two Brave settings screenshots, and the DuckDuckGo screen recording.

## Fairness rules (apply when reading results)

- Defaults and non-default modes (Brave Aggressive) are separate columns.
- The known-tracker case (S4) is included on purpose. Blocklist browsers *should* win it, and that must be reported.
- DuckDuckGo results come from fewer, manual runs, in its normal profile and on port 8443, and are reported as such.
- No claim that Form Guard is better overall is made. Every cell shows `k/n`, and inconclusive or excluded runs are listed with reasons (`annotations.json`, `exclusions.json`).
