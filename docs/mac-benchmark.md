# Running the competitive benchmark on macOS (DuckDuckGo, Brave, Chrome)

This is the step that turns "Chrome has no protection" into a real comparison. **Nothing here has been run yet**, and the scripts have not been executed on macOS by the author of this repo (they were written on Linux). the results in `results/` are Linux Chrome for Testing only until these runs are committed.

## 0. Prerequisites

- macOS, Node 22.18+, Python 3, `mkcert` (`brew install mkcert nss`).
- Browsers installed, versions noted from their About pages.

## 1. Local certificates and hostnames

```bash
npm ci
./bench/mac/setup.sh      # creates a local CA with mkcert, issues a cert for the Leak Lab hosts,
                          # and appends Leak Lab hostnames to /etc/hosts (asks for sudo)
```

The hosts file maps `connect.facebook.net` to 127.0.0.1, so blocklists act on a real tracker hostname. **Run `./bench/mac/teardown.sh` straight after the session**, or real Facebook embeds stay broken on that Mac.

## 2. Chrome and Brave (automated)

Brave's Shields lists download after first launch, so each run starts from a **warmed template profile**:

```bash
# one-time: launch Brave with a template profile, wait about 2 minutes, check brave://components shows the ad-block lists, quit
"/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" --user-data-dir="$PWD/.profiles/brave-template"
# for Aggressive mode, set Shields → Trackers & ads blocking → Aggressive in a second template (.profiles/brave-aggressive)

node bench/run.ts --browser "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" --profile-template .profiles/brave-template   --no-map-hosts --label brave-standard   --guard off --runs 10 --out results/<date>-mac
node bench/run.ts --browser "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" --profile-template .profiles/brave-aggressive --no-map-hosts --label brave-aggressive --guard off --runs 10 --out results/<date>-mac
node bench/run.ts --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --no-map-hosts --label chrome-stable --guard off --runs 10 --out results/<date>-mac
node bench/run.ts --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --no-map-hosts --label chrome-stable --guard on  --runs 10 --out results/<date>-mac
```

## 3. DuckDuckGo (manual protocol)

DuckDuckGo for macOS can't be driven over CDP. `setup.sh` forwards port 443 to 8443 on loopback, so the server runs unprivileged:

```bash
node packages/leak-lab/src/server.ts --results results/<date>-mac
```

In DuckDuckGo, open `https://lab.test/manual`. Enter the browser label with its exact version (e.g. `duckduckgo-macos-1.xxx-default`), choose a scenario and follow the numbered steps: paste the shown synthetic identifier, press Tab, click Submit. Then press **Record result**. Do 10 runs per scenario, and screen-record the session. Repeat in Safari if you want it included.

## 4. Summarise

```bash
python3 bench/analyse.py results/<date>-mac
python3 bench/compare.py results/<date>-mac results/<date>-linux   # cross-browser table
```

## Fairness rules

- Defaults and non-default modes are reported in separate columns.
- Known-tracker hostnames (`connect.facebook.net`) are included on purpose, because that is where blocklists should win. Expect Brave and DuckDuckGo to block S4. Report it.
- Manual runs are fewer and slower. Say so next to the numbers.
