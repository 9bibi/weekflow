# Weekflow

Weekflow is a calm personal planner for small daily habits, a weekly calendar, focus sessions, and a personal list of books and films.

## Run locally

- Use Node.js 22.13 or newer.
- Run `npm install` once, then `npm start`.
- Open `http://localhost:3000` and create an account.

The app stores accounts and planner data in `data/store.json` for local development. That file is ignored by Git. Before deploying, set `SESSION_SECRET` to a long random value. The focus ambience is generated locally in the browser and does not need an API key or network access.

## Main sections

- **My day:** habit check-ins, daily progress, today's events, and a 25/5 focus timer.
- **My week:** a weekly time grid, event creation, and event removal.
- **Books and films:** planned and completed lists with author/director, rating, and review.
- **Appearance:** a pastel light theme and a muted dark theme, saved on the current device.

## Stack

- Express server written in TypeScript (`server.ts`).
- TypeScript browser client (`public/app.ts`), served as JavaScript using Node's built-in TypeScript type stripping.
- EJS page shell and responsive CSS.

This initial version uses Node's built-in TypeScript stripping and therefore requires Node 22.13+. For a larger deployment, move the JSON file store to MongoDB or another database and use a dedicated persistent session store.
