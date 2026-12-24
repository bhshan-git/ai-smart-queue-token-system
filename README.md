# AI Smart Queue and Token System for Ration Shops and Government Offices

A Modern Web Application project that lets citizens book a queue token from home
instead of standing in long lines at ration shops and government offices.
AI predicts the waiting time so people arrive only when their turn is near —
especially helpful for elderly citizens.

**Live demo:** https://muse.ai/s/smart-queue-demo-exn72r3xawxojy/AATx14QfeWQKC-cwgcsxoGLXKEaS3F1_CSGsKvA-TXk
**GitHub Pages demo:** https://bhshan-git.github.io/ai-smart-queue-token-system/

## Problem
- Long queues at ration shops and government offices waste hours.
- Elderly and working people suffer the most.
- No information about how long the wait will be.

## Solution / Features
- Register / login as citizen or counter admin (JWT authentication).
- Book a token from home: choose centre + service.
- AI-predicted waiting time and expected turn time.
- AI Crowd Forecast + Best Time to Visit: expected crowd for every open
  hour at the selected centre as a colour-coded chart (closed hours shown
  grey), plus a recommended quietest upcoming visiting window so citizens
  can plan around peak hours.
- Centre timings (IST, Monday–Saturday; Sunday closed): ration shops
  9 AM–1 PM & 4–7 PM, Tehsil Office 10 AM–5 PM, Maha e-Seva Kendra
  9 AM–6 PM. Outside these hours the forecast shows "Centre Closed" with
  the next opening time instead of a queue.
- My Tokens with live status: waiting → near turn → now serving → served.
- Live Queue Board for all centres (projector-friendly).
- Counter/Admin panel: call next token, mark served / no-show.
- ML model (Random Forest) for waiting-time prediction.

## AI Features
- **Waiting-time prediction** — Random Forest model estimates how many
  minutes a citizen will wait and when their turn will come, from queue
  length, open counters, average service time, hour and day of week.
- **Crowd forecast** — expected queue and crowd level (Low / Medium /
  High) for every open hour at a centre, from hour, day of week, centre
  type and historical queue length; closed hours are marked Closed.
- **Best-time recommendation** — the quietest upcoming visiting window
  (later today, or the next open day when the centre is closed), with its
  expected wait compared to going right now.

> The ML models are currently trained on synthetic data generated from
> realistic queue/crowd patterns (see [ml/README.md](ml/README.md));
> the same code can be retrained on real token data once collected.

## Architecture
```
React frontend (Vite, port 5173)
        |  REST API + JWT
Node.js + Express backend (port 5000)
        |
PostgreSQL database  (or in-memory demo mode if DATABASE_URL is not set)

Python ML module (scikit-learn) — trains the waiting-time prediction model;
the backend uses the same prediction logic in src/utils/predictWait.js
```

## Tech Stack
React · Vite · Node.js · Express · PostgreSQL · JWT · bcrypt ·
Python · scikit-learn (Random Forest) · REST API

## Folder Structure
```
ai-smart-queue-token-system/
├── index.html                  # GitHub Pages demo (single file)
├── frontend/                   # React + Vite web app
│   └── src/ (App.jsx, api.js, components/)
├── backend/                    # Node.js + Express REST API
│   └── src/ (server.js, db.js, routes/, middleware/, utils/)
├── database/                   # schema.sql + seed.sql (PostgreSQL)
├── ml/                         # Python waiting-time prediction model
└── docs/                       # Project report outline + viva questions
```

## How to Run

### 1. Backend
```bash
cd backend
npm install
npm start          # http://localhost:5000/api/health
```
No database setup is needed for a quick demo: if `DATABASE_URL` is not set,
the backend runs in **in-memory demo mode** with seeded Satara centres.
For PostgreSQL, copy `.env.example` to `.env`, set `DATABASE_URL`, then run
`database/schema.sql` and `database/seed.sql` in your database.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```
Register as a citizen to book tokens, or as admin to use the counter panel.

### 3. ML model (optional)
```bash
cd ml
pip install -r requirements.txt
python train_model.py
python predict.py --queue-length 12 --counters 2 --avg-service-time 4 --hour 11
python forecast.py --train   # crowd-forecast model (optional)
python forecast.py --centre-type ration_shop --historical-queue 18
```

### Quick demo only
Open `index.html` in any browser — a self-contained simulation with sample data.

## API Endpoints
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/health | – | Server status |
| POST | /api/auth/register | – | Register (citizen/admin) |
| POST | /api/auth/login | – | Login, returns JWT |
| GET | /api/centres | – | Centres, services, queue status |
| GET | /api/centres/:id/forecast | – | AI crowd forecast (8 AM–8 PM, closed hours marked) + centre hours, open/closed status, next opening and best time to visit |
| POST | /api/tokens | citizen | Book a token |
| GET | /api/tokens/my | citizen | My tokens with live status |
| GET | /api/tokens/board | – | Live queue board data |
| GET | /api/tokens/predict | – | Predicted waiting time |
| POST | /api/tokens/call-next | admin | Call next token at a centre |
| POST | /api/tokens/:id/served | admin | Mark token served |
| POST | /api/tokens/:id/no-show | admin | Mark token no-show |

## Base Papers
1. Soman et al., "Mobile-Augmented Smart Queue Management System for Hospitals", IEEE CBMS 2020. DOI: 10.1109/CBMS49503.2020.00086
2. Limlawan & Anussornnitisarn, "Development of Waiting Time Predictor Based Artificial Neural Network", IOP 2020. DOI: 10.1088/1757-899X/847/1/012026
3. Loureiro et al., "Predicting Multiple Domain Queue Waiting Time via Machine Learning", Springer LNCS 2023. DOI: 10.1007/978-3-031-36805-9_27

## Security

This project was audited in two rounds against a 30-category security
checklist (access control, IDOR, privilege escalation, JWT, CORS, rate
limiting, injection, XSS, and more) on 23 December 2026. Highlights:
server-side admin authorization, bcrypt password hashing, parameterized
SQL queries, CORS origin allowlist, auth rate limiting, security
headers, admin self-registration blocked outside demo mode, HttpOnly
cookie sessions with server-side logout revocation, updated
dependencies, and 15 automated security regression tests
(`cd backend && npm test`).

Full report, findings, fixes, and production recommendations:
[docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md)

## Documentation
- [Project report outline](docs/PROJECT_REPORT_OUTLINE.md)
- [Viva questions & answers](docs/VIVA_QUESTIONS.md)
- [Security audit report](docs/SECURITY_AUDIT.md)
- [ML module](ml/README.md)

---
Bhushan Mahavir Niprul · Third Year B.Tech, AI & DS · Yashoda Technical Campus, Satara
