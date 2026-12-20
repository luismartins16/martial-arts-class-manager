# Local walkthrough

From the repository root, install with `npm ci --ignore-scripts`. The first install needs the npm registry or a populated package cache. Use Node 24.11 and npm 11 to reproduce the tested setup.

## Browser

Run `npm run demo` and use the exact local address printed by Vite. Keep the process running. Use one tab at a time.

1. **Visão geral** starts at 18 athletes in three groups. The attendance panel uses completed sessions. Dates move with the seed date.
2. **Alunos → Editar perfil** lets you toggle a team uniform, change belt degrees and edit an optional birth year. Refresh to verify persistence. Use **+ Novo aluno** for a fictional entry.
3. **Aulas** lists the open Kids 1 session from yesterday. Choose **Presente** and set scores, mark remaining entries explicitly, save and complete the class. Compare its history with **Calendário → Semana**.
4. **Segurança** downloads the local records as CSV or JSON. **Repor demo** replaces this demo's browser key and reloads the page. Downloaded files remain on disk.

![Class history](images/classes.png)

## Mobile

Run `npm run mobile` with an SDK 54 compatible Expo development environment. The command starts Metro in offline mode. A connected emulator or compatible client still needs access to Metro. Use a disposable emulator for evaluation. The Android package and SQLite filename are dedicated to this demo.

The first run seeds 18 fictional profiles, 12 completed sessions and 72 attendance rows. Choose **Hoje** and start a class or add an extra session. Test attendance, the fight timer and **Calendário**. **Repor demo** clears and reseeds the seven demo tables in a transaction. The web and mobile fixtures are generated independently. Notification sounds depend on device settings.

## Troubleshooting

If browser storage is disabled, use an ordinary browser profile with local storage enabled. Different ports have separate storage. Reset restores the fixture, including after experimental edits. Web exports are for inspection, with no import flow. Use `npm run check` and `npm run bundle` to validate the source without installing on a phone.
