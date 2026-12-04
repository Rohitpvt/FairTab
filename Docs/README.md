# FairTab Architecture & Blueprint Documentation

This directory contains the authoritative product, architecture, design, and operational documentation for **FairTab**:

1. `PRD.md` — Product Requirements Document
2. `TRD.md` — Technical Requirements Document
3. `SDD.md` — Software Design Document
4. `FRONTEND_STYLE_ARCHITECTURE.md` — Visual System, Tokens & Frontend Architecture
5. `DATABASE_SCHEMA.md` — Firestore, Storage & IndexedDB Schema
6. `APP_FLOW.md` — Navigation & End-to-End User Flows
7. `ROADMAP.md` — Phase 0–10 Engineering Roadmap
8. `TASK_BREAKDOWN.md` — Epic & Task Breakdown
9. `SETUP_GUIDE.md` — Local Development & Emulator Setup
10. `DEPLOYMENT_GUIDE.md` — GitHub Pages & Firebase Deployment Guide
11. `FINAL_BROWSER_CHECKLIST.md` — Pre-Release QA Checklist
12. `SHOW_HN.md` — Show HN Launch Draft
13. `assets/demo.png` — Application preview screenshot

Recommended reading order:
`PRD.md` → `TRD.md` → `SDD.md` → `FRONTEND_STYLE_ARCHITECTURE.md` → `DATABASE_SCHEMA.md` → `APP_FLOW.md` → `ROADMAP.md` → `TASK_BREAKDOWN.md` → `SETUP_GUIDE.md` → `DEPLOYMENT_GUIDE.md` → `FINAL_BROWSER_CHECKLIST.md`.

The project runs React 19 + TypeScript + Vite 8 + Tailwind CSS v4 on GitHub Pages (with Firebase Hosting/Vercel API support), backed by Firebase Authentication, Cloud Firestore, Cloud Functions, optional Cloud Storage / S3 receipts, a Dexie/IndexedDB outbox, and a Workbox-powered PWA.
