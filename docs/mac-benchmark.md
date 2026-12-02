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

brew install node@22 mkcert nss git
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

This runs every scenario 10 times in each of:

- Chrome (default)
- Brave Standard
- Brave Aggressive
- Chrome for Testing without protection
- Chrome for Testing **with Form Guard**

Browser windows don't appear (headless). Hostnames are mapped inside each browser, so `/etc/hosts` isn't touched.

For a quicker first look, use `RUNS=3 ./bench/mac/run-automated.sh` (about 25 minutes).

**Canary check:** scenario `newsletter/S4` sends to `connect.facebook.net`, a known tracker. If Brave shows S4 delivered in every run, its lists weren't loaded and the Brave numbers are invalid. `comparison.md` prints a warning when that happens.

## 2. DuckDuckGo for macOS (manual, because it can't be automated)

**2a. One-time setup.** This adds Leak Lab hostnames to `/etc/hosts` and trusts a local certificate, and asks for your password:

```bash
./bench/mac/setup.sh
```

**2b. Start the Leak Lab server** in its own Terminal window, and keep it open:

```bash
sudo "$(which node)" packages/leak-lab/src/server.ts --port 443 --results results/$(date -u +%Y-%m-%d)-mac
```

**2c. In DuckDuckGo:**

1. Turn **off** the DuckDuckGo VPN if you use it.
2. Keep all protections at their defaults.
3. Open **https://lab.test/manual**.
4. Enter the browser label, e.g. `duckduckgo-macos-1.123.0-default` (use your real version).
5. Pick a scenario, then click **Start a new run** and **Open the scenario page**.
6. Follow the numbered steps exactly:
   - **Paste** the shown value in one go (Cmd+V).
   - Press **Tab** to leave a field.
   - Click **Submit** when told.
   - If DuckDuckGo offers to fill or create a Duck Address, dismiss it and paste the shown value.
7. Close the scenario tab, return to the manual page, and click **Record result**.

Do **5 runs** of each scenario in the **core set**:

- `newsletter`
- `phone`
- `race`
- `multiform`
- `iframe`
- `bodies`
- `unsupported`

That's 35 runs, about 45 minutes. If you have time, do the rest of the list too.

Screen-record the session (Cmd+Shift+5) as supporting evidence.

**2d. When finished:**

```bash
./bench/mac/teardown.sh                 # removes the /etc/hosts entries (important: it restores real Facebook)
python3 bench/analyse.py results/<date>-mac
python3 bench/compare.py results/<date>-mac
```

## 3. Send back

The whole `results/<date>-mac/` folder (or commit and push it), the two Brave settings screenshots, and the DuckDuckGo screen recording.

## Fairness rules (apply when reading results)

- Defaults and non-default modes (Brave Aggressive) are separate columns.
- The known-tracker case (S4) is included on purpose. Blocklist browsers *should* win it, and that must be reported.
- DuckDuckGo results come from fewer, manual runs, and are reported as such.
- No claim that Form Guard is better is made from fewer than the runs above. Every cell shows `k/n`.
