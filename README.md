# Nightlife Coordination App

Full-stack JavaScript app inspired by `https://yoyo44.herokuapp.com/`.

## Features

- Unauthenticated users can search and view bars in any area.
- Authenticated users can mark themselves as "going tonight" for a bar.
- Authenticated users can remove themselves from a bar.
- Search context is preserved after login so users do not need to search again.

## Tech stack

- Backend: Node.js + Express + express-session
- Auth: local username/password (`bcryptjs`)
- Storage: local JSON file (`data/db.json`)
- Frontend: vanilla HTML/CSS/JS
- Venue data: Yelp API (when `YELP_API_KEY` is set), with demo fallback data

## Environment variables

Copy `.env.example` to `.env` and set values:

```bash
PORT=3000
SESSION_SECRET=change-me-in-production
YELP_API_KEY=your-yelp-api-key
```

## Run locally

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## API overview

- `GET /api/bars?location=Paris`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/bars/:barId/going`
- `DELETE /api/bars/:barId/going`

## Notes

- If `YELP_API_KEY` is not configured, the app still works using demo bar data.
- For production hosting, set a strong `SESSION_SECRET`.

