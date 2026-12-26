# SECURITY

Demo preview forms only validate in the browser. Use fictional values. Keep .env files private, and never put the service-role key or `DATABASE_URL` in the web app.

With Supabase connected, sessions are verified on every request, roles are scoped rows checked by PostgreSQL functions, row level security guards every read, suspended accounts lose access immediately, and role changes, suspensions and competition decisions are written to `audit_logs`. See [Permissions matrix](PERMISSIONS_MATRIX.md).

## Uploads

- Files go from the browser straight to Supabase Storage. Storage policies only let the right scope upload: Organization Admins for their organization, Squad Leaders for their squad, tournament managers for their tournament, and the match's Referees or tournament managers for evidence.
- Paths are fixed per item (`organizations/<id>/…`, `squads/<id>/…`, `tournaments/<id>/…`, `matches/<id>/…`), and the database checks the path and the caller's scope again in `set_media` and `add_match_evidence` before the file is linked.
- The `media` bucket is public and accepts PNG, JPEG or WebP up to 2 MB. The `evidence` bucket is private, accepts PNG, JPEG, WebP or PDF up to 10 MB, and is shown only to the match's Referees and tournament managers through signed links that expire after 10 minutes.

## Support requests

Support requests and their messages are visible only to the person who opened them and to Platform Staff with the support module. Each account can have at most 5 unclosed requests. No email is sent.

## Still to do before a public launch

Rate limits on sign-up and sign-in, restrictive CORS for the API, and log redaction. Test suspended users and unauthorized role changes against the live project, not only the local PGlite tests.
