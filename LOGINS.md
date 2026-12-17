# Local logins

These are **demo accounts for local development only**. They come from the seed script
(`prisma/seed.mjs`) and exist only in the local SQLite database (`prisma/dev.db`).
None of them are real people or real email addresses.

Sign in at <http://localhost:3000/login>.

**Every account uses the same password: `password123`**

(Checked against `prisma/dev.db` on 2026-12-16.)

## Accounts in your current database

| Email | Name | What they can do |
|---|---|---|
| `director@example.com` | Dana Director | Director of **The cool pageant** and **Miss Sunshine State 2027 (demo)** |
| `judge1@example.com` | Jordan Judge | Judge in **This is my first pageant!**, **The cool pageant** and **Miss Sunshine State 2027 (demo)** |
| `judge2@example.com` | Riley Reviewer | Judge in **Miss Sunshine State 2027 (demo)** |
| `ava@example.com` | Ava Martinez | Director of **This is my first pageant!**; contestant in **The cool pageant** and **Miss Sunshine State 2027 (demo)** |
| `mia@example.com` | Mia Chen | Contestant in **Miss Sunshine State 2027 (demo)** |
| `lily@example.com` | Lily Johnson | Contestant in **Miss Sunshine State 2027 (demo)** |
| `zoe@example.com` | Zoe Okafor | Contestant in **Miss Sunshine State 2027 (demo)** |
| `grace@example.com` | Grace Patel | Contestant in **Miss Sunshine State 2027 (demo)** |

Good starting points:

- **Director view:** `director@example.com`, then open a pageant from the dashboard.
- **Judge score sheet:** `judge1@example.com`, then open a pageant under "Judging".
- **Contestant view:** `ava@example.com`.

## After re-seeding (`npm run db:seed`)

The seed keeps every account above and the same password. It replaces the old demo pageant with
**Sunshine State Natural Pageant 2027 (demo)**, which is built from the Natural template:

- `director@example.com` directs it.
- `judge1@example.com` and `judge2@example.com` judge it.
- Contestants: `ava`, `mia`, `zoe`, `lily` and `grace` `@example.com`.
- Two walk-ins, Sophie Nguyen and Harper Brooks, were registered at the desk. They have no
  accounts and can't sign in.
- `tabulator@example.com` (Taylor Tabulator, password `password123`) is its tabulator: they see
  Scoring, Results, Print & export and the Change log, but can't change anything. This account is
  created by the seed, so it doesn't exist until you re-seed.
- **PIN judge Pat Panelist** has no email. Go to <http://localhost:3000/join>, type event code
  **`SUN-ST7`**, pick Pat Panelist, and enter PIN **`246810`**. Pat judges only the last category.
  Five wrong PINs in 15 minutes lock Pat out; the director can unlock on the Contestants & judges tab.

Re-seeding doesn't touch "This is my first pageant!" or "The cool pageant".

## Accounts you create yourself

Accounts made through **Sign up** (`/register`) use whatever password you chose. Passwords are
stored only as bcrypt hashes, so they can't be looked up. They aren't listed here.

## Don't use these anywhere real

The seed refuses to run when `NODE_ENV=production`. Never create these accounts, or reuse this
password, on a shared or production server.
