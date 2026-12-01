# LORD'S ESPORTS — BGMI Community Website + Backend

This project includes the responsive website, a Node.js/Express API, a SQLite database, and a password-protected admin dashboard.

## Features
- Real join requests stored in SQLite
- Rate-limited public registration endpoint
- Admin login using bcrypt password hashes and signed 8-hour JWT sessions
- Admin tools to approve/reject/delete registrations
- Create/delete BGMI tournaments
- Add/delete leaderboard players
- Public API endpoints for health, tournaments, and leaderboard

## Run locally

Requirements: Node.js 20+ and npm.

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create a `.env` file by copying `.env.example`.
3. Generate a password hash (use a strong password of at least 12 characters):
   ```bash
   node scripts/make-admin-hash.js "YourStrongPasswordHere"
   ```
   Copy the printed hash into `ADMIN_PASSWORD_HASH` in `.env`.
4. Set `JWT_SECRET` to a long random secret (at least 32 random characters), and choose your admin username.
5. Start:
   ```bash
   npm start
   ```
6. Open `http://localhost:3000` for the public site and `http://localhost:3000/admin` for the admin dashboard.

## Deploy

Deploy as a Node.js web service on a host that supports persistent disks/volumes.

- Build/install command: `npm install`
- Start command: `npm start`
- Node version: 20 or newer
- Set environment variables: `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, and `DATA_DIR`.
- Attach a persistent disk/volume and set `DATA_DIR` to its mounted path. Without persistent storage, SQLite data may be lost when the host restarts or redeploys.
- Keep `.env` and database files private. Never commit secrets or the database to Git.

The site and API are served from the same origin, so the join form posts to `/api/register` automatically.

## API overview

Public:
- `GET /api/health`
- `POST /api/register` — JSON: `{ "player": "...", "contact": "...", "role": "Assaulter" }`
- `GET /api/tournaments`
- `GET /api/leaderboard`

Admin (send `Authorization: Bearer <token>`):
- `POST /api/admin/login`
- `GET /api/admin/registrations`
- `PATCH /api/admin/registrations/:id` — `{ "status": "Approved" }` (or Pending/Rejected)
- `DELETE /api/admin/registrations/:id`
- `POST /api/admin/tournaments`
- `PATCH /api/admin/tournaments/:id`
- `DELETE /api/admin/tournaments/:id`
- `POST /api/admin/leaderboard`
- `DELETE /api/admin/leaderboard/:id`

## Important notes
- This is a starter production-minded backend, but before public launch configure HTTPS, strong secrets, persistent storage, backups, and your host's access controls.
- The admin dashboard stores its short-lived token in browser localStorage. Log out on shared devices.
- The site does not claim to be affiliated with or endorsed by KRAFTON/BGMI.
- Tournament prizes, rules, contact links and community social links are intentionally not fabricated; add your official details before launch.
