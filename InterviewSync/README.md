# InterviewSync — On-Site Interview Orchestration & Smart Matching System

Full-stack **MERN** application designed to eliminate walk-in hiring drive bottlenecks (long lobby wait times, unclear interviewer availability, tech stack mismatches, and fragmented feedback).

> All source code, configs, and scripts live strictly inside `./InterviewSync/`.

## Architecture

```
InterviewSync/
├── package.json              # Root convenience scripts
├── README.md
├── backend/                  # Express + Mongoose + Zod + JWT API
│   ├── .env.example
│   ├── package.json
│   ├── src/
│   │   ├── config/           # env.js, db.js (optional replica-set transactions)
│   │   ├── constants/        # domain.js (ROLES, ROUNDS, statuses, verdicts)
│   │   ├── middleware/       # auth.js (JWT + RBAC), validate.js, errorHandler.js
│   │   ├── models/           # User, CandidateProfile, InterviewerProfile, AvailabilitySlot, Room, Interview, RoundLog
│   │   ├── routes/           # auth, candidates, interviewers, rooms, hr, lobby, ai
│   │   ├── services/         # auth, candidate, room, matching, booking, interviewer, lobby, aiHooks
│   │   ├── utils/            # errors.js, asyncHandler.js, skills.js
│   │   ├── validators/       # Zod request schemas
│   │   ├── scripts/seed.js   # Realistic sample data generator
│   │   ├── app.js
│   │   └── server.js
│   └── tests/matching.test.js
└── frontend/                 # React 18 + Vite + Tailwind CSS + React Router
    ├── .env.example
    ├── package.json
    └── src/
        ├── api/client.js
        ├── context/AuthContext.jsx
        ├── components/       # Layout, StatusBadge, Modal, CandidateLinks, FeedbackTimeline, ProtectedRoute, EmptyState
        └── pages/            # LoginPage, CandidateDashboard, InterviewerDashboard, HrDashboard, LobbyDisplayPage
```

## Quick Start

### 1. Prerequisites
- **Node.js** `>= 18.x`
- **MongoDB** running locally (`mongodb://127.0.0.1:27017`) or MongoDB Atlas URI (replica set recommended for multi-document transactions; standalone MongoDB is automatically supported with atomic conditional updates + compensating rollbacks).

### 2. Environment Files
Copy the example env files:
```bash
cp InterviewSync/backend/.env.example InterviewSync/backend/.env
cp InterviewSync/frontend/.env.example InterviewSync/frontend/.env
```

### 3. Install Dependencies
From `InterviewSync/`:
```bash
npm run install:all
```

### 4. Seed Realistic Sample Data
```bash
npm run seed
```
Demo accounts created (password for all: **`Password@123`**):
| Role | Email |
| :--- | :--- |
| **HR Coordinator** | `hr@interviewsync.demo` |
| **Interviewer** | `arjun.interviewer@interviewsync.demo` |
| **Candidate** | `karthik.candidate@interviewsync.demo` |

### 5. Run Backend & Frontend
In two terminals inside `InterviewSync/`:
```bash
npm run dev:backend    # http://localhost:5000
npm run dev:frontend   # http://localhost:5173
```

### 6. Run Backend Unit Tests
```bash
npm run test:backend
```

## Core Features Implemented

- **JWT Auth & RBAC**: `CANDIDATE`, `INTERVIEWER`, `HR` roles enforced on both backend routes and React routes.
- **Candidate Portal (`/candidate`)**: Profile & portfolio builder (primary/secondary stacks, clickable LinkedIn/LeetCode/GitHub/Live Project URLs), live queue position, current round, exact floor/cabin routing, delay grace countdown, and drive timeline.
- **Interviewer Console (`/interviewer`)**: Availability slot lock/unlock manager, preferred stacks & eligible rounds, emergency cancel (releases remaining slots & auto-requeues affected candidates), evaluation console with candidate links and structured verdicts (`PASS`/`SELECT`/`HOLD`/`REJECT`), and AI question generator stub.
- **HR Drive Coordinator (`/hr`)**:
  - Waiting queue with **duplicate flag badges** (alias email, phone, or GitHub URL matches highlighted without hiding records).
  - **Smart Recommendation Engine**: Hard filters (`LOCKED_AVAILABLE` slot, free & non-emergency interviewer, round eligibility, non-`MAINTENANCE` room) + overlap score `(matchingSkills / candidatePrimarySkills) * 100` + one-click match approval.
  - **Room & Floor Allocator**: Track cabins across floors, add new cabins, toggle `MAINTENANCE`.
  - **Edge-Case Orchestration**: `NO_SHOW`, `DELAYED` (10-minute grace window), `ON_HOLD` (without locking cabin/interviewer), `Re-queue`, and consolidated multi-round feedback timeline.
- **Public Live Lobby Display (`/lobby`)**: Auto-refreshing (10s) read-only dark-mode board showing room occupancy, floor/cabin routing, next-up queue, and live stats.
- **Concurrency & Double-Booking Prevention**:
  - MongoDB transactions when running on a replica set / Atlas.
  - Atomic conditional `findOneAndUpdate` lock guards with compensating rollback on standalone MongoDB.
  - Partial unique indexes on `Interview` (`uniq_active_room`, `uniq_active_interviewer`, `uniq_active_slot`, `uniq_active_candidate`).
- **Modular AI Hooks (`/api/ai/*`)**: Clearly marked `rule-based-stub` endpoints for Feedback Summarizer, GitHub/Project Question Generator, and Wait-Time Predictor.

## Key REST API Routes

| Method | Route | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Health check |
| `POST` | `/api/auth/register` | Public | Register user & profile |
| `POST` | `/api/auth/login` | Public | Sign in & receive JWT |
| `GET` | `/api/auth/me` | Auth | Hydrate current session |
| `GET` | `/api/candidates/me/routing` | `CANDIDATE` | Live routing & timeline |
| `PUT` | `/api/candidates/me/profile` | `CANDIDATE` | Update stack & links |
| `GET` | `/api/candidates` | `HR` | List all candidates with duplicate flags |
| `GET` | `/api/candidates/:id/history` | `HR`, `INTERVIEWER` | Multi-round feedback timeline |
| `GET` | `/api/interviewers/me/dashboard` | `INTERVIEWER` | Slots & active evaluations |
| `PUT` | `/api/interviewers/me/profile` | `INTERVIEWER` | Update cabin/stacks/rounds |
| `POST` | `/api/interviewers/me/slots` | `INTERVIEWER` | Create & lock slot |
| `PATCH` | `/api/interviewers/me/slots/:slotId` | `INTERVIEWER` | Lock/unlock slot |
| `POST` | `/api/interviewers/me/emergency` | `INTERVIEWER` | Emergency cancel & auto-requeue |
| `POST` | `/api/interviewers/interviews/:id/start` | `INTERVIEWER`, `HR` | Mark round `IN_PROGRESS` |
| `POST` | `/api/interviewers/interviews/:id/feedback` | `INTERVIEWER` | Submit verdict & auto-progress |
| `GET` | `/api/rooms` | Auth | List cabins & statuses |
| `POST` | `/api/rooms` | `HR` | Add cabin |
| `PATCH` | `/api/rooms/:roomId/status` | `HR` | Toggle `AVAILABLE` / `MAINTENANCE` |
| `GET` | `/api/hr/overview` | `HR` | Aggregated coordinator snapshot |
| `GET` | `/api/hr/recommendations/:candidateId` | `HR` | Smart Recommendation Engine |
| `POST` | `/api/hr/matches/approve` | `HR` | Atomic match approval |
| `POST` | `/api/hr/interviews/:id/no-show` | `HR` | Mark `NO_SHOW` & release resources |
| `POST` | `/api/hr/interviews/:id/delay` | `HR` | Mark `DELAYED` (10m grace) & release |
| `POST` | `/api/hr/candidates/:id/on-hold` | `HR` | Move to `ON_HOLD` |
| `POST` | `/api/hr/candidates/:id/requeue` | `HR` | Return candidate to `WAITING` |
| `GET` | `/api/lobby` | Public | Read-only live lobby feed |
| `GET` | `/api/ai/feedback-summary/:candidateId` | `HR`, `INTERVIEWER` | Feedback Summarizer stub |
| `GET` | `/api/ai/project-questions/:candidateId` | `HR`, `INTERVIEWER` | Project Question Generator stub |
| `GET` | `/api/ai/wait-time/:candidateId` | `CANDIDATE`, `HR` | Wait-Time Predictor stub |
