# Deskspace

Read `HANDOFF.md` first: it explains the current state, where the code is, how to run, test and build, and the known gotchas.
`docs/DECISIONS.md` explains why things are built the way they are. Add a new entry there whenever a decision changes.

House rules for this project:
- Deskspace never closes a window or ends a process: it only minimizes and restores.
- Keep the real-input smoke tests passing (`npm run smoke:*` in `app/`) and add one for every new user flow.
- On Windows, edit files with the Edit tool or Node, not PowerShell `Set-Content`; commit with `git commit -F <file>`.
- After a feature: bump the version, `npm run dist`, commit and push, then update `HANDOFF.md` and `docs/DECISIONS.md`.
