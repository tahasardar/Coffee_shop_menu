# Running the menu on a Windows PC

`run-menu.bat` starts the menu server and keeps it running. It uses the
production build (`yarn build` + `yarn start`), not `yarn dev` — the dev server
recompiles on every request and shows error overlays, which is wrong for a
machine left on in the cafe.

## First time

1. Install [Node.js LTS](https://nodejs.org) and enable Yarn:
   ```
   corepack enable
   ```
2. Copy the project folder onto the PC.
3. Copy your `.env.local` in by hand — it is gitignored, so it does not travel
   with the code.
4. Open the folder in Command Prompt and run:
   ```
   yarn install
   yarn build
   ```
5. Double-click `scripts\windows\run-menu.bat` to check it starts.

Open <http://localhost:3000> on the PC, or `http://<pc-ip>:3000` from a phone on
the same Wi-Fi.

## Start it automatically at boot

**Task Scheduler** — starts before anyone logs in, which is what you want for a
machine that just needs to be on.

1. Press `Win+R`, run `taskschd.msc`.
2. *Create Task…* (not "Basic Task").
3. **General** tab:
   - Name: `Daily Dose Menu`
   - Select **Run whether user is logged on or not**
   - Tick **Run with highest privileges** (required only if you use port 80)
4. **Triggers** tab → *New…* → Begin the task: **At startup** → OK.
5. **Actions** tab → *New…* → Action: **Start a program**
   - Program/script: `C:\path\to\menu\scripts\windows\run-menu.bat`
   - Start in: `C:\path\to\menu`
6. **Settings** tab:
   - Tick **If the task fails, restart every** → 1 minute
   - Untick **Stop the task if it runs longer than** (it should run forever)
7. OK, enter the Windows password when prompted.

Reboot to confirm it comes back on its own.

**Simpler alternative** — press `Win+R`, run `shell:startup`, and drop a
shortcut to `run-menu.bat` in that folder. Easier to set up, but it only starts
*after* someone logs in, so the menu stays down until a person signs in.

## Changing the port

Edit the two lines at the top of `run-menu.bat`:

```bat
set PORT=3000
set HOSTNAME=0.0.0.0
```

- `PORT=80` serves at `http://<pc-ip>` with no port in the address. Requires
  "Run with highest privileges", and nothing else on the PC may be using port 80
  (IIS and Skype are the usual culprits).
- `HOSTNAME=0.0.0.0` allows phones on the same Wi-Fi to reach it.
  Use `127.0.0.1` to restrict it to this PC.

## Allowing phones to connect

Windows Firewall blocks the port by default. In an **admin** Command Prompt:

```
netsh advfirewall firewall add rule name="Daily Dose Menu" dir=in action=allow protocol=TCP localport=3000
```

Give the PC a static IP (or a DHCP reservation on the router), otherwise the
address changes and your QR codes stop working.

## After you change the code

```
git pull
yarn install
yarn build
```

Then restart the task (or reboot). The script only builds when no build exists,
so it will not rebuild on its own.
