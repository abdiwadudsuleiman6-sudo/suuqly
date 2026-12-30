# Suuqly — The Alibaba of Garissa & Northern Kenya

> **Your Marketplace. Your Community.**

## Problem Statement & SDG Alignment

Small traders, pastoralists, and retail buyers across Garissa County and Northern Kenya rely on fragmented WhatsApp groups, informal brokers, and cash transactions without transparent bulk pricing, supplier verification, or reliable payment protection — **Suuqly** solves this with a unified, KES-denominated multi-vendor B2B & retail marketplace featuring verified local suppliers, bulk tier pricing, Request for Quotation (RFQ) workflows, and Safaricom M-Pesa Daraja Escrow.

This project advances **UN SDG 8 — Decent Work and Economic Growth (Target 8.3)**: *promote development-oriented policies that support productive activities, decent job creation, entrepreneurship, creativity, and innovation, and encourage the formalization and growth of micro-, small-, and medium-sized enterprises, including through access to financial services.*

---

## Live Deployments

- **Frontend (Netlify):** [https://suuqe.netlify.app/](https://suuqe.netlify.app/)
- **Backend API (Render):** [https://suuqly.onrender.com](https://suuqly.onrender.com)
- **Interactive Swagger API Docs:** [https://suuqly.onrender.com/api/docs](https://suuqly.onrender.com/api/docs)

---

## Demo Login Accounts

Use these accounts on the login page (or via the **1-Click Demo Login Bar**) to explore each role:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Buyer / Customer** | `customer@suuqly.co.ke` | `Customer123!` |
| **Verified Supplier (Solar & Hardware)** | `seller1@suuqly.co.ke` | `Seller123!` |
| **Verified Supplier (Wholesale & Camel Dairy)** | `seller2@suuqly.co.ke` | `Seller123!` |
| **Platform Admin** | `admin@suuqly.co.ke` | `Admin123!` |

---

## Run Locally in Under 15 Minutes

### Prerequisites
- **Node.js 18+** and **npm**
- **MongoDB** running locally (`mongodb://127.0.0.1:27017/suuqly`) **or** a free MongoDB Atlas connection string

### 1. Clone and install dependencies
```bash
git clone https://github.com/abdiwadudsuleiman6-sudo/suuqly.git
cd suuqly
npm run install:all
```

### 2. Configure environment variables
Copy the example environment file into `server/.env`:
```bash
# macOS / Linux
cp server/.env.example server/.env

# Windows (PowerShell)
Copy-Item server/.env.example server/.env
```
Open `server/.env` and set your MongoDB URI and JWT secret:
```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/suuqly
JWT_SECRET=your-local-dev-secret
CLIENT_URL=http://localhost:5173
```
*(Optional: Leave the `MPESA_*` variables empty to run automatically in **Daraja Sandbox Demo Mode**.)*

### 3. Start both backend and frontend
```bash
npm run dev
```
On first startup against an empty MongoDB database, `SeedService` automatically seeds **7 Garissa suppliers**, **24 products**, **9 user accounts**, reviews, sample RFQs, and a sample order.

- **React App:** [http://localhost:5173](http://localhost:5173)
- **NestJS API:** [http://localhost:5000/api/health](http://localhost:5000/api/health)
- **Swagger Docs:** [http://localhost:5000/api/docs](http://localhost:5000/api/docs)

---

## Running Automated Tests

```bash
cd server

# Jest unit tests (ProductsService pagination, filtering, reviews)
npm test

# End-to-end API test (Auth + RFQ + Order/M-Pesa workflow)
npm run test:e2e
```

---

## Tech Stack

- **Frontend (`/client`):** React 18, Vite, TypeScript, Tailwind CSS, Lucide Icons, React Router
- **Backend (`/server`):** NestJS 11, Mongoose 8 / MongoDB, JWT RBAC (`customer`, `seller`, `admin`), Swagger/OpenAPI (`@nestjs/swagger`), Multer image uploads
- **Payments:** Safaricom M-Pesa Daraja STK Push (with automatic Sandbox Demo Mode fallback) + Cash on Delivery
