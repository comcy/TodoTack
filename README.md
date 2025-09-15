# TodoStack

Ein einfaches TODO Tool mit CLI (terminal UI) und optionaler REST API.

## Features

- Aufgaben anlegen, bearbeiten, löschen, abhaken
- Fälligkeits-Datum/Zeit (`dueAt`)
- Mehrere Scopes (Tags) pro TODO (`scopes` via Komma getrennt)
- Erinnerung mit Datum/Zeit (`remindAt`) – visuelle Hervorhebung + akustisches Signal wenn ausgelöst
- Filter nach Scopes (Taste `f`)
- Datums-Filter: Heute (t), Woche (w), 14 Tage (2), Monat (m)
- Sortierung umschaltbar (s): erstellt, fällig auf/ab, Titel
- Auto-Refresh alle 30s + Reminder Glocke
- Mehrere Themes (aktuell: `default`, `dark-alt`)
- Prioritäten (P1..P5 farblich) und Wiederkehrende Aufgaben (daily, weekly, ...)

## CLI starten

```
npm run dev:cli
```

## Tastenkürzel

| Taste | Aktion |
|-------|--------|
| a | Neues TODO anlegen |
| e | Ausgewähltes TODO bearbeiten |
| d | Ausgewähltes TODO löschen (Bestätigung) |
| Enter | TODO fertig/noch offen toggeln |
| f | Scopes Filter setzen/entfernen |
| s | Sortierreihenfolge durchschalten |
| t | Datumsfilter Heute an/aus |
| w | Datumsfilter Woche an/aus |
| 2 | Datumsfilter 14 Tage an/aus |
| m | Datumsfilter Monat an/aus |
| 0 | Datumsfilter zurücksetzen |
| r | Manuell neu laden |
| q / Ctrl+C | Beenden |

## Neues TODO Formular

Beim Anlegen wirst du nach folgenden Feldern gefragt:

1. Titel (Pflicht)
2. Fällig: `YYYY-MM-DD` oder `YYYY-MM-DD HH:MM` (optional)
3. Scopes: Komma oder Leerzeichen getrennt (`work,react`) (optional)
4. Erinnerung: gleiches Format wie Fällig (optional)
5. Priorität: Zahl 1 (niedrig) bis 5 (hoch) – Standard 3
6. Wiederkehr: Pattern (z.B. `daily`, `weekly`, `monthly`, `weekdays`, `custom:3d`, `custom:2w`)

## Darstellung

- ✔ / ✘ Status
- `[YYYY-MM-DD HH:MM]` Fälligkeitsinfo oder nur Zeit falls heute
- `@scope` Tags in Blau
- Checkbox [ ] / [✔]
- Farblicher Status (rot = offen, grün = erledigt Icon)
- Fälligkeits-Datum grau
- ⏰ Symbol wenn Erinnerung gesetzt, hinterlegt wenn fällig
- `⟳` Symbol bei Wiederkehr
- `P1..P5` farblich: 5 rot, 4 magenta, 3 gelb, 2 grün, 1 blau
- `!` (rot) Überfällig, `~` (magenta) Fällig innerhalb der nächsten 24h

## Theme ändern

In der Config unter `~/.todostack/todostackconf.json` Feld `"theme"` setzen:

```
{
	"todosFile": "/pfad/zur/todos.json",
	"theme": "dark-alt"
}
```

Danach CLI neu starten.

## API starten

```
npm run dev:server
```

Endpoints (Auszug):

- GET /todos
- POST /todos `{ title, dueAt?, scopes?: string[], remindAt?, priority?, recur? }`
- PATCH /todos/:id (Felder wie oben)
- DELETE /todos/:id

## Datenformat

```json
{
	"id": "...",
	"title": "...",
	"done": false,
	"created_at": "ISO",
	"updated_at": "ISO",
	"dueAt": "ISO|null",
	"scopes": ["work","project"],
	"remindAt": "ISO|null",
	"priority": 3,
	"recur": "daily"
}
```

Alte Einträge ohne diese Felder werden automatisch migriert (Defaults: keine Scopes, kein dueAt, kein remindAt).

## Roadmap Ideen

- System-Notifications / native Toasts für Erinnerungen
- Wiederkehrende Aufgaben
- Prioritäten + farbliche Gewichtung
- Export / Import
- Sync (lokal <-> remote)

## Was sind "echte" Reminder?

Aktuell: rein visuelle + akustische Hervorhebung innerhalb der CLI alle 30s (Polling). 

"Echte" Reminder wären z.B.:
1. Hintergrund-Daemon/Service, der unabhängig von der geöffneten CLI läuft.
2. Native System-Benachrichtigungen (Windows Toast, macOS Notification Center, Linux notify-send).
3. Optional E-Mail / Push (später erweiterbar).
4. Garantierte Auslösung genau zur Zeit (Scheduling statt Polling, z.B. node-cron oder OS Scheduler).
5. Persistente Speicherung, dass eine Erinnerung bereits zugestellt wurde (um Wiederholungen zu vermeiden).

Das könnte man umsetzen durch einen kleinen Node-Prozess, der beim Start in die Autostart-Umgebung gelegt wird und die `todos.json` überwacht oder eine eigene kleine DB hält.

## Reminder Daemon

Eigener Prozess für Desktop-Notifications (Windows/macOS/Linux) via `node-notifier`.

Dev:
```
npm run dev:daemon
```
Prod:
```
npm run build
npm run start:daemon
```

Status-Datei: `~/.todostack/reminder-state.json`

### Autostart Beispiele

Linux systemd (User): `~/.config/systemd/user/todostack-reminder.service`
```
[Unit]
Description=TodoStack Reminder

[Service]
ExecStart=/usr/bin/node /PFAD/zu/TodoStack/dist/daemon/reminderDaemon.js
Restart=on-failure

[Install]
WantedBy=default.target
```
Aktivieren:
```
systemctl --user enable --now todostack-reminder.service
```

macOS launchd: `~/Library/LaunchAgents/com.todostack.reminder.plist`
```
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.todostack.reminder</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/local/bin/node</string>
    <string>/PFAD/zu/TodoStack/dist/daemon/reminderDaemon.js</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict></plist>
```
Laden:
```
launchctl load ~/Library/LaunchAgents/com.todostack.reminder.plist
```

Windows Aufgabenplanung:
1. Neue Aufgabe: Trigger "Beim Anmelden".
2. Aktion: node.exe Argument Pfad zur reminderDaemon.js.
3. Hintergrund ausführen aktivieren.

Optional Dienst (`nssm`):
```
nssm install TodoStackReminder node.exe C:\Pfad\TodoStack\dist\daemon\reminderDaemon.js
```

Viel Spaß!