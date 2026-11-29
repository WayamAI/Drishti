# Backend Requests / Issues

Log of anything found during frontend integration that needs a backend change. The backend repo is owned by a separate session — do not edit it; file issues here instead.

## Open

- **Policies `documentUrl` / `policyLibraryUrl` fields missing.** Neither field exists anywhere in `openapi.json` or `FRONTEND_HANDOFF.md` as of this sprint (not even flagged pending). Policies' documented CRUD surface (`/policies`, `/policies/:id`, `/policies/:id/archive`, `/policies/:id/controls/:controlId`) has no document/library URL. Frontend will build the "Open document" / "Policy library" UI against the handoff doc's described shape, degrading to plain text / hidden link when absent, until these fields ship.
