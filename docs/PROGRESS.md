# Progress

What stands between the engine and 1.0.0. The contract is `program-docs/engines/engine-sales-crm-doc.md`
and `program-docs/ux/sales-crm.md`.

Done: schema, records, rules and operations, outputs, reports, sample, undo, screens, tours; unit tests
at 100 % with the acceptance scenarios, 200 random worlds and the volume scenario; host suites for the
shell, the read-only program, the sample, the backup, the tasks, the tours and the imports.

Left:

- the QA gates on every screen, dialog and button, and what is typed as a dialog opens;
- `npm run verify` as a whole, the packed package's smoke test, the changelog;
- the first npm release, then the `crm` program.
