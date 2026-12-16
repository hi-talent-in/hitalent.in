# Letters module

Staff fill in an internship offer letter or an internship/experience
certificate and send it for approval. The admin (admin@hitalent.in) approves
or rejects it with a note. Only an approved letter is rendered as a signed
PDF. Spec: krantikaridev/self#3541.

## Roles

| Role   | Can                                                          |
|--------|--------------------------------------------------------------|
| admin  | approve/reject letters, see all letters, assign roles         |
| staff  | create, fill and submit letters; see and download their own   |
| intern | see and download letters addressed to their email             |
| agent  | (service token) create, fill and submit letters, nothing more |

A user can hold several roles (table `user_roles`). Only the admin assigns
roles, and only `staff` and `intern`; the admin role belongs to the
configured admin account and can't be granted through the API.
The migration that replaces `users."isAdmin"` runs on server start, before
sync, or by hand with `npm run migrate`.

## Settings (server `.env`)

| Variable                 | What                                                         |
|--------------------------|--------------------------------------------------------------|
| `LETTER_SIGNATURE_PATH`  | Path to the signature image (.png/.jpg/.webp), **outside the repo**. Unset: approved letters show a "[signature not configured]" box. |
| `LETTERS_AGENT_TOKEN`    | Token for the agent service account (header `X-Agent-Token`). Unset: agent access is off. Never commit it. |
| `ADMIN_EMAIL`            | Admin account; defaults to `admin@hitalent.in`.               |
| `PUPPETEER_EXECUTABLE_PATH` | Optional Chrome/Chromium for PDF rendering.                |

The signature image must never be committed: this repository is public.
`.gitignore` ignores `*signature*.png|jpg|jpeg|webp` and `signature/`.

## API

All routes take `Authorization: <JWT>` (or `Bearer <JWT>`) from the existing
login; the agent sends `X-Agent-Token` instead.

- `GET /letters/templates`: the two templates and their fields
- `POST /letters` `{type, fields, recipientEmail?}`: create a draft (staff, agent)
- `PATCH /letters/:id` `{fields?, recipientEmail?}`: edit a draft or rejected letter (author)
- `GET /letters/:id/preview`: HTML preview, never signed
- `POST /letters/:id/submit`: send for approval; the admin is notified in-app
- `POST /letters/:id/approve` `{note?}` / `POST /letters/:id/reject` `{note}`: admin only
- `GET /letters/:id/pdf`: signed PDF, approved letters only
- `GET /letters/:id/audit`: who created, submitted, approved/rejected, downloaded, and when
- `GET /letters`, `GET /letters/:id`, `GET /letters/notifications`
- `GET /admin/me`, `GET /admin/users`, `PUT /admin/users/:id/roles` `{roles}` (admin)

Reference numbers are `HT/OL/YYYY/NN` (offer) and `HT/IC/YYYY/NN`
(certificate), allocated on approval and unique per type and year.

## Tests

Tests need a throwaway Postgres database (default `letters_test` on
localhost:5433, user `postgres`; override with `DBHOST`, `DBPORT`, `DBUSER`,
`DBPASS`, `DBNAME`) and a Chromium for the PDF tests:

    cd server && npm test

They use fake people only and a generated placeholder signature image.
