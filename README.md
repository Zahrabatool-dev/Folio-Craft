# FolioCraft — Portfolio Builder

🔗 **Live:** https://folio-craft-6frg.vercel.app · **API:** https://folio-craft-two.vercel.app

Full-stack portfolio builder: build a portfolio in a 5-step wizard, publish it
to a shareable link, and export it as a standalone ZIP. Originally a final-year
project; since then it has been audited, security-fixed and extended in three
improvement phases (see the phase reports).

## Features

- **10 templates** with live previews in the gallery (`templates.html`)
  and in the wizard's template step (using your entered details, with
  sample content filling gaps), plus "Use this template" preselection
- **5-step wizard** with autosave indicator, drag-drop / keyboard reorder of
  skills and projects
- **Import:** GitHub username → select public repos as projects;
  resume PDF → parsed fields for review before applying (file never stored)
- **AI writing help** (optional; set any one of `GEMINI_API_KEY`,
  `GROQ_API_KEY` or `OPENROUTER_API_KEY` on the backend — priority
  Gemini → Groq → OpenRouter with fallback on rate limits):
  "Improve with AI" for bio and project descriptions, always review-first
- **Customization:** accent color, font choice, section visibility toggles —
  applied across all 10 templates, preview and ZIP export
- **Auth:** email/password + Google OAuth (manual OAuth2 flow), httpOnly
  cookie sessions with refresh rotation, email verification (required to
  publish), password reset
- **Publishing:** share links, custom username link (`/p/<username>`),
  unpublish, version history with restore
- **Contact inbox:** visitor messages from published portfolios land in the
  dashboard with an unread badge and email notification
- **Analytics:** views with bot/owner/repeat-visit dedupe, device breakdown
- **QR codes** generated locally in the browser, with preview modal
- **Export:** standalone ZIP; Print / Save PDF from the preview page
  (browser print dialog)
- **Images:** Cloudinary hosting when configured, base64 fallback otherwise
- Multiple portfolios per account (safety cap 50)

## Tech stack

- **Frontend:** HTML, CSS, vanilla JavaScript (no framework)
- **Backend:** Node.js, Express, MongoDB (Mongoose)
- **Deployment:** Vercel (frontend + backend projects from this one repo),
  GitHub Actions CI (backend tests + JS syntax checks)

## Structure

```
Frontend/   landing, gallery, wizard, preview, dashboard, 10 templates
Backend/    Express API: auth, portfolio, public, analytics, messages,
            uploads, import (GitHub/resume), AI improve
.github/    CI workflow
```

## Notes / honest limitations

- Share-page social preview tags are set client-side; crawlers that don't run
  JavaScript see the static fallback tags (true per-portfolio OG cards would
  need server-side rendering).
- Resume parsing is heuristic — always review imported fields; scanned
  (image-only) PDFs have no text layer and cannot be imported.
- AI help needs a Gemini, Groq or OpenRouter API key configured on the
  backend; without one the button explains that AI is not configured yet.
  Free-tier limits and data policies differ per provider (see the Phase 3
  report).
