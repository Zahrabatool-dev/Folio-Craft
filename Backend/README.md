# FolioCraft Backend — Complete Setup Guide

## Folder Structure

```
foliocraft-backend/
├── server.js              ← Main server file
├── package.json           ← Dependencies
├── vercel.json            ← Vercel config
├── .env.example           ← Environment variables template
├── config/
│   └── database.js        ← MongoDB connection
├── models/
│   ├── User.js            ← User schema
│   └── Portfolio.js       ← Portfolio schema
├── middleware/
│   └── auth.js            ← JWT verification
├── routes/
│   ├── auth.js            ← Register, Login, Profile
│   ├── portfolio.js       ← Save, Load, Publish
│   ├── public.js          ← Share link view
│   └── analytics.js       ← Views & stats
└── frontend-integration/
    ├── api.js             ← Frontend mein add karo
    └── auth-modal.html    ← Login/Register UI
```

---

##  STEP BY STEP SETUP

### Step 1: MongoDB Atlas Setup (Free Database)

1. **https://mongodb.com/atlas** pe jao
2. **"Try Free"** click karo → Account banao
3. **"Create a New Cluster"** → **M0 (Free Forever)** select karo
4. Region: **Singapore ya Mumbai** (Pakistan ke liye nearest)
5. Cluster banao (2-3 min lagti hai)

#### Database User banao:
- Left panel → **Database Access** → **Add New Database User**
- Username: `foliocraft_user`
- Password: koi strong password
- Role: **Read and write to any database**
- **Add User** click karo

#### Network Access:
- Left panel → **Network Access** → **Add IP Address**
- **"Allow Access From Anywhere"** (0.0.0.0/0) → Confirm
  > Production mein specific IPs allow karo

#### Connection String lo:
- **Database** → **Connect** → **Connect your application**
- Driver: **Node.js** → Version: **4.1 or later**
- Connection string copy karo:
  ```
  mongodb+srv://foliocraft_user:<password>@cluster0.xxxxx.mongodb.net/foliocraft
  ```
- `<password>` ki jagah apna actual password dalo

---

### Step 2: Backend Deploy to Vercel

1. **GitHub account** banao (agar nahi hai)
2. Backend folder ko GitHub repo mein push karo:
   ```bash
   cd foliocraft-backend
   git init
   git add .
   git commit -m "Initial backend setup"
   # GitHub pe new repo banao, phir:
   git remote add origin https://github.com/YOUR_USERNAME/foliocraft-backend.git
   git push -u origin main
   ```

3. **https://vercel.com** jao → **Continue with GitHub**
4. **"New Project"** → Apna repo import karo
5. **Environment Variables** add karo (Vercel dashboard mein):

   ```
   MONGODB_URI    = mongodb+srv://...your connection string...
   JWT_SECRET     = a-very-long-random-secret-string-at-least-32-chars
   JWT_EXPIRES_IN = 7d
   FRONTEND_URL   = https://your-frontend-url.vercel.app
   NODE_ENV       = production
   ```

6. **Deploy** click karo!
7. Vercel aapko ek URL dega: `https://foliocraft-backend-xxx.vercel.app`

---

### Step 3: Frontend Mein Backend Connect Karo

#### 3a. `api.js` add karo:
- `frontend-integration/api.js` file copy karo
- Apne frontend folder mein rakho
- **Line 7** update karo:
  ```javascript
  const API_URL = 'https://your-actual-backend.vercel.app/api';
  ```

#### 3b. `index.html` update karo:
```html
<!-- </body> se pehle add karo -->
<script src="api.js"></script>

<!-- Nav mein theme-btn se pehle add karo: -->
<div class="nav-user" id="navUser">
  <button class="nav-login-btn" id="navLoginBtn">Login / Register</button>
  <div class="nav-user-info" id="navUserInfo" style="display:none">
    <span class="nav-user-name" id="navUserName">User</span>
    <button class="nav-logout-btn" id="navLogoutBtn">Logout</button>
  </div>
</div>
```

#### 3c. Auth modal add karo:
- `auth-modal.html` ka content copy karo
- `index.html` ke `</body>` se pehle paste karo

#### 3d. `wizard.js` mein save function update karo:
Wizard ke **Finish button** ke paas jahan `localStorage.setItem('portfolioData', ...)` hai, wahan ke baad yeh add karo:
```javascript
// Server pe bhi save karo
if (window.FolioAPI && window.FolioAPI.isLoggedIn()) {
  try {
    await window.FolioAPI.savePortfolio(portfolioData);
    toast('Portfolio cloud mein save ho gaya! ', 'success');
  } catch(err) {
    console.warn('Cloud save failed:', err.message);
    // Local save hoga, koi baat nahi
  }
}
```

#### 3e. `wizard.html` mein bhi add karo:
```html
<script src="api.js"></script>
```

---

### Step 4: Test Karo

1. Browser mein `index.html` kholo
2. **"Login / Register"** click karo
3. Register karo
4. Wizard fill karo
5. **Test API**: Browser console mein:
   ```javascript
   fetch('https://your-backend.vercel.app/api/health')
     .then(r => r.json()).then(console.log)
   ```
   Response: `{ status: "ok", message: "FolioCraft Backend chal raha hai!" }`

---

## 📡 API Endpoints Reference

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/auth/register` | Register | ❌ |
| POST | `/api/auth/login` | Login | ❌ |
| GET | `/api/auth/me` | My profile | ✅ |
| PUT | `/api/auth/change-password` | Password change | ✅ |
| GET | `/api/portfolio` | Portfolio load | ✅ |
| PUT | `/api/portfolio` | Portfolio save | ✅ |
| POST | `/api/portfolio/:id/publish` | Publish karo | ✅ |
| GET | `/api/portfolio/:id/share-link` | Share link | ✅ |
| POST | `/api/portfolio/:id/unpublish` | Unpublish + purana link band | ✅ |
| GET | `/api/public/p/:shareId` | Public view | ❌ |
| GET | `/api/analytics/overview` | Stats | ✅ |
| POST | `/api/public/contact/:shareId` | Visitor contact message `{name,email,message,website}` (honeypot) | ❌ |
| GET | `/api/messages` | Contact inbox (newest 100) + `unreadCount` | ✅ |
| PATCH | `/api/messages/:id/read` | Mark message read | ✅ |
| PATCH | `/api/messages/read-all` | Mark all messages read | ✅ |
| DELETE | `/api/messages/:id` | Delete message | ✅ |
| GET | `/api/health` | Health check | ❌ |

## Phase 1 notes

- **Contact inbox:** visitors POST to `/api/public/contact/:shareId` (published
  portfolios only, 10/hour/IP rate limit, hidden `website` honeypot field).
  Messages are saved in the `messages` collection and the owner also gets a
  fail-soft email notification (reply-to = sender) when `EMAIL_*` env vars are
  configured. Owners read/manage them via `/api/messages`.
- **Analytics dedupe:** public views from bots/link-preview fetchers
  (WhatsApp, Telegram, Discord, crawlers, headless, curl, …), from the
  portfolio owner (valid Bearer token), and repeat views from the same
  visitor within 30 minutes are not counted. Repeat detection uses a salted
  sha256 hash of IP + user-agent + portfolio id (`visitorHash` on the view);
  raw IPs are never stored and the hash is never exposed publicly.
- **No auto-created portfolio:** registration (email + Google) and
  `GET /api/portfolio` no longer create an empty "My Portfolio".
  `GET /api/portfolio` returns `{success:true, portfolio:null}` until the
  user creates one (`POST /api/portfolio/create` or first wizard save via
  `PUT /api/portfolio`).

## Phase 2 notes

- **Cookie auth:** login/register/Google set two httpOnly cookies and no
  token is ever returned in JSON or in a redirect URL. `fc_access`
  (15 min JWT, `Path=/`) authenticates API calls; `fc_refresh` (30 day
  JWT, `Path=/api/auth`) is rotated by `POST /api/auth/refresh`. Both are
  `Secure; SameSite=None` because frontend and backend are cross-site.
  Only the sha256 hash of each refresh token is stored
  (`users.refreshSessions[]`); replaying an already-rotated refresh token
  revokes **all** sessions and bumps `tokenVersion`. `POST /api/auth/logout`
  revokes the presented session and clears both cookies. Change/reset
  password and account deletion revoke everything (change-password then
  issues fresh cookies). Cookie-authenticated mutations require the
  `X-FolioCraft-Client: web` header (or an allowed `Origin`) as a CSRF
  check; `Authorization: Bearer` still works for API clients/back-compat
  only. `JWT_EXPIRES_IN` is no longer used. For local HTTP tests only,
  `COOKIE_SECURE=false` drops the `Secure` attribute — never in production.
- **Email verification:** new email/password registrations get a
  verification email (`FRONTEND_URL/verify-email.html?token=…`, hashed
  token, 24 h, single use; `GET /api/auth/verify-email`,
  `POST /api/auth/resend-verification`). Publishing is blocked with
  `403 {code:'EMAIL_NOT_VERIFIED'}` until verified. **Grandfather rule:**
  pre-Phase-2 accounts (`verificationRequired` unset/false) and Google
  accounts are treated as verified and can always publish. Sending is
  fail-soft when `EMAIL_*` vars are missing.
- **Username slugs:** `PUT /api/auth/username`, `GET
  /api/auth/username-available?username=` (3–30 chars, lowercase
  letters/numbers/hyphens, reserved words rejected). Share links prefer
  `/p/<username>` (`shareUrl`, plus `slugUrl`/`shareId`); the unguessable
  `/p/<shareId>` link keeps working. Public routes
  (`/api/public/p|check|contact/:idOrSlug`) resolve shareId first, then
  username → owner's latest published portfolio.
- **Version history:** every portfolio save (`PUT`) and publish snapshots
  content fields into `portfolioversions` (deduped, capped at 10,
  fail-soft). `GET /api/portfolio/:id/versions`,
  `POST /api/portfolio/:id/versions/:versionId/restore` (snapshots current
  state first as `pre-restore`; restore never touches
  `isPublished`/`shareId`/views).
- **Image hosting:** `POST /api/uploads/image {image:<data URL>, kind?}`
  uploads to Cloudinary (signed server-side, folder `foliocraft/<userId>`,
  PNG/JPG/WebP/GIF, ≤2 MB) and returns `{url, publicId}`. Without
  `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET`
  it returns `501 {code:'CLOUDINARY_NOT_CONFIGURED'}` and the frontend
  falls back to base64. Portfolio image fields accept data URLs or our
  Cloudinary URLs only; deleting a portfolio/account best-effort destroys
  its hosted images.
- **Tests:** `npm test` in `Backend/` runs `node --test tests/` — pure
  unit tests (slug, cookies, CSRF, refresh rotation/reuse, Cloudinary
  signing/URLs, snapshots, verification) with no DB or network needed.

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/auth/refresh` | Rotate refresh cookie, new access cookie | cookie + CSRF header |
| POST | `/api/auth/logout` | Revoke session, clear cookies | cookie + CSRF header |
| GET | `/api/auth/verify-email?token=` | Verify email (single-use) | ❌ |
| POST | `/api/auth/resend-verification` | Resend verification email | ✅ |
| PUT | `/api/auth/username` | Set username slug | ✅ |
| GET | `/api/auth/username-available?username=` | Slug availability | ✅ |
| GET | `/api/portfolio/:id/versions` | Version history list | ✅ |
| POST | `/api/portfolio/:id/versions/:versionId/restore` | Restore a version | ✅ |
| POST | `/api/uploads/image` | Upload image to Cloudinary | ✅ |

---

## ❓ Common Problems & Fixes

### "MongoDB connection failed"
→ Check karo: MONGODB_URI sahi hai? Password mein `@` ya `#` hain to URL encode karo.
→ Network Access mein `0.0.0.0/0` allow hai?

### "CORS error in browser"
→ Vercel mein `FRONTEND_URL` environment variable mein apna frontend URL sahi daalo.

### "JWT_SECRET not set"
→ Vercel dashboard → Project → Settings → Environment Variables check karo.

### "404 on Vercel"
→ `vercel.json` file project root mein hai? Sahi content hai?

---

## Security Notes (Production ke liye)

1. `JWT_SECRET` minimum 64 random characters ka hona chahiye
2. MongoDB Network Access mein specific IPs allow karo
3. Rate limiting already set hai (100 req/15min)
4. Passwords bcrypt se hash hote hain (12 rounds)

---

## Database Collections

MongoDB mein yeh collections ban jaenge automatically:
- `users` - User accounts
- `portfolios` - Portfolio data + analytics

---
