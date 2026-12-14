# FleetFlow — Intelligent Fleet and Vehicle Tracking Management System

FleetFlow is an integrated fleet operations, GPS tracking, route management, delivery Proof of Delivery (POD), maintenance scheduling, and operational reporting platform built for multi-city logistics operations (8 cities).

## Project Documentation
- [Software Requirements Specification (SRS)](Docs/FleetFlow%20Software%20Requirements%20Specification%20(SRS).docx) (`FF-SRS-001`)
- [Software Design Document (SDD)](Docs/FleetFlow%20Software%20Design%20Document%20(SDD).docx) (`FF-SDD-001`)
- [Software Testing and Quality Assurance Document (STQ)](Docs/FleetFlow%20Software%20Testing%20and%20Quality%20Assurance%20Document.docx) (`FF-STQ-001`)

## Tech Stack
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Leaflet + OpenStreetMap, i18n (`EN`, `HI`, `MR`)
- **Backend:** Node.js, Express.js, TypeScript, Zod, PDFKit
- **Database & Services:** Supabase PostgreSQL (`btree_gist` exclusion constraints, partitioned `location_updates`), Supabase Auth, Supabase Realtime, Supabase Storage (`delivery-proofs`), Row Level Security (RLS)
- **Testing:** Vitest, Supertest, React Testing Library

## Repository Structure
```text
.
├── Docs/                    # SRS, SDD (with architecture & UI screenshots), and STQ reports
├── backend/                 # Express + TypeScript REST API, GPS validator, simulator & monitor
│   ├── src/
│   └── tests/               # Supertest + Vitest API & business rule tests
├── frontend/                # React + Vite + Tailwind + Leaflet web application
│   └── src/
└── README.md
```

## Setup

### 1. Environment Variables
Create `backend/.env` and `frontend/.env` (both are gitignored):

**`backend/.env`**
```env
PORT=4000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
SUPABASE_POD_BUCKET=delivery-proofs
OSRM_BASE_URL=https://router.project-osrm.org
NOMINATIM_BASE_URL=https://nominatim.openstreetmap.org
```

**`frontend/.env`** *(never put `SUPABASE_SERVICE_ROLE_KEY` here)*
```env
VITE_API_BASE_URL=http://localhost:4000/api/v1
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

### 2. Supabase Storage Bucket
In Supabase **Storage**, create a **private** bucket named `delivery-proofs` (matching `SUPABASE_POD_BUCKET=delivery-proofs`) for Proof of Delivery photos.

### 3. Install Dependencies
```bash
npm --prefix backend install
npm --prefix frontend install
```

### 4. Run Locally
Start the backend (`http://localhost:4000`) and frontend (`http://localhost:5173`) in separate terminals:
```bash
npm --prefix backend run dev
npm --prefix frontend run dev
```

## Demo Accounts
All seeded demo accounts use password `FleetFlow@123` (or use the quick-login buttons on `/login`):

| Role | Email |
|---|---|
| System Admin | `admin@fleetflow.in` |
| Fleet Manager (Mumbai) | `manager.mum@fleetflow.in` |
| Fleet Manager (Pune) | `manager.pun@fleetflow.in` |
| Dispatcher (Mumbai) | `dispatcher.mum@fleetflow.in` |
| Maintenance Officer | `maint.mum@fleetflow.in` |
| Driver | `driver1@fleetflow.in` |
| Customer Service | `cs@fleetflow.in` |

## Build & Test
```bash
# Backend build & tests (9/9 passing)
npm --prefix backend run build && npm --prefix backend test

# Frontend build & tests (2/2 passing)
npm --prefix frontend run build && npm --prefix frontend test
```
