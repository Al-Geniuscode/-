# Al-Genius — Website + Backend

The frontend is a static HTML/CSS/JavaScript site designed for GitHub Pages. The `backend/` folder contains the Node.js + Express API and SQLite database layer.

## Included pages

- Public: Home, About, Services, Portfolio, Pricing, Contact, FAQ, Privacy Policy, Terms & Conditions.
- Account: Register, Login, User Dashboard, Admin Dashboard, Contact Admin.

## Frontend setup

1. Open `api-config.js`.
2. Set `window.ALGENIUS_API_BASE` to your deployed API URL plus `/api`, for example `https://YOUR-SERVICE.onrender.com/api`.
3. Publish the contents of this folder to the GitHub Pages repository.
4. The existing language toggle uses each page's `data-ar` / `data-en` attributes. The new account and legal screens are currently Arabic-first; their navigation and shared site controls remain available.

For local frontend testing, run a static server from this folder, e.g. `python -m http.server 5500`, then open `http://localhost:5500`.

## Backend local setup

Requirements: Node.js 20 or newer.

```bash
cd backend
npm install
```

Copy `.env.example` to `.env` and set a long random `SESSION_SECRET`, a unique `ADMIN_EMAIL`, and a strong `ADMIN_PASSWORD` (at least 12 characters). Then run:

```bash
npm start
```

API health check: `http://localhost:4000/api/health`.

The first administrator is created from the environment variables when the API starts. Its display name defaults to **Youssef**. Never commit `.env`, database files, or real credentials to GitHub.

## Deploy backend to Render

1. Create a new Web Service from this repository and set **Root Directory** to `backend`.
2. Build command: `npm install`; Start command: `npm start`.
3. Add a persistent disk mounted at `/var/data`.
4. Set environment variables in Render:
   - `NODE_ENV=production`
   - `DB_PATH=/var/data/algenius.sqlite`
   - `SESSION_SECRET` = a long random secret
   - `ADMIN_NAME=Youssef`
   - `ADMIN_EMAIL` = the administrator's email
   - `ADMIN_PASSWORD` = a strong password (12+ characters)
   - `FRONTEND_ORIGINS=https://al-geniuscode.github.io`
5. Copy the Render service URL and set `api-config.js` to `https://YOUR-SERVICE.onrender.com/api`.
6. Redeploy the GitHub Pages frontend after changing `api-config.js`.

If your GitHub Pages origin changes, update `FRONTEND_ORIGINS` to the exact origin (scheme + host, no page path).

## API routes

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `POST /api/messages` — authenticated user sends a message to the admin
- `GET /api/messages/mine` — user's messages
- `GET /api/admin/overview` — admin-only users and messages
- `POST /api/admin/reply` — admin-only reply

## Database

SQLite creates these tables automatically: `users`, `conversations`, and `messages`. Passwords are hashed with bcrypt. Sessions are stored in SQLite, cookies are HttpOnly, authentication endpoints are rate-limited, and admin routes enforce server-side role checks.

## Important production notes

- Keep the SQLite database on a persistent disk; ephemeral hosting storage can be erased during redeploys.
- The frontend and backend are on different origins. The backend is configured for credentialed CORS and secure cross-site cookies in production; some browser privacy settings may block third-party cookies. A custom domain arrangement with frontend and API on the same site is preferable for a production launch.
- Review the Privacy Policy and Terms & Conditions with a qualified adult/legal professional before accepting real users. Add email verification, password reset, backups, monitoring, and a formal data-retention policy before commercial launch.
- Do not place private API keys, admin passwords, or database files in the public frontend repository.


## Password recovery
Password recovery uses a single-use token emailed through SMTP (30-minute expiry). Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `FRONTEND_URL` in the backend environment before enabling the forgot-password flow. Without SMTP configuration, the API safely refuses to send reset links and does not expose reset tokens.


## صفحات تفاصيل الخدمات والأعمال
- لكل خدمة صفحة مستقلة باسم `service-*.html`.
- لكل مشروع صفحة تفاصيل مستقلة باسم `project-*.html` تشمل الوصف والصورة والتقنيات والرابط عند توفره.
- المشاريع الافتراضية الثلاثة (Nova Café وPixel Store وBright Academy) نماذج توضيحية وليست مواقع عملاء حقيقية.
- روابط المشاريع الفعلية غير المتاحة تُعرض بدون رابط منشور حتى يتم تزويدنا بالرابط الصحيح.
