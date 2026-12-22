# BecheDaw.com

### Community Buy & Sell Marketplace for Pre-Owned Goods

BecheDaw.com is a full-stack community marketplace designed to make buying and selling pre-owned products easier, safer, and more convenient. It connects buyers and sellers through a trusted platform with product discovery, seller verification, secure payments, and order management.


## 🎯 Project Purpose

The purpose of BecheDaw.com is to create a secure and organized marketplace where people can discover, buy, and sell pre-owned products.

The platform provides role-based access, seller approval, listing moderation, and secure transaction management to build a trustworthy marketplace experience.

## ✨ Key Features

### 👤 Authentication & Authorization
- Secure authentication using Better Auth.
- JWT-based API authentication.
- Role-based access control for Admin, Buyer, and Seller.
- Protected routes and APIs.
- Seller approval workflow.

### 🛍️ Product & Listing Management
- Browse publicly available products without logging in.
- View detailed product information.
- Search and filter listings.
- Product categories.
- Seller listing creation and management.
- Admin listing approval and moderation.

### 🛒 Buyer Features
- Buyer dashboard.
- Browse and explore products.
- Wishlist management.
- Buy Now functionality.
- Order management.
- Order tracking and delivery information.
- Product reviews after delivery.

### 🏪 Seller Features
- Seller application and approval system.
- Seller dashboard.
- Manage product listings.
- Track orders and sales.
- Manage seller profile.

### 🛡️ Admin Features
- Admin dashboard.
- Manage users.
- Promote users to seller applicants.
- Review and approve seller applications.
- Manage sellers.
- Manage product categories.
- Manage and moderate listings.
- Manage orders.
- Monitor marketplace activities.

### 💳 Payment & Orders
- Stripe Checkout integration.
- Secure server-side payment verification.
- Payment status management.
- Order creation and management.
- Delivery status tracking.
- Idempotent payment processing.

### 🤖 AI Shopping Assistant
- AI-powered shopping assistance.
- Product discovery using real marketplace listings.
- Helps users find relevant products.

## 🧰 Technologies Used

### Frontend
- Next.js (App Router)
- React
- TypeScript
- Tailwind CSS
- shadcn/ui
- Motion

### Backend
- Node.js
- Express.js
- TypeScript
- MongoDB
- Mongoose

### Authentication & Security
- Better Auth
- JWT
- Role-Based Access Control (RBAC)

### Payment & AI
- Stripe
- Google Gemini API

### Database & Deployment
- MongoDB Atlas
- Vercel (Frontend)
- Render (Backend)

## 📦 NPM Packages Used

The project uses separate frontend and backend dependencies.

**Frontend dependencies:**
- next
- react
- react-dom
- typescript
- tailwindcss
- motion

**Backend dependencies:**
- express
- mongoose
- better-auth
- stripe
- typescript

**Additional dependencies:**

Other packages used for validation, authentication, UI components, API handling, and utilities are maintained in the respective `package.json` files.

> Note: Verify all package names against the actual frontend and backend package.json files before publishing this list.

## 🔐 Test Credentials

Use the following test accounts to explore the different roles.

| Role | Email | Password |
|---|---|---|
| Admin | `ADMIN_TEST_EMAIL` | `ADMIN_TEST_PASSWORD` |
| Buyer | `BUYER_TEST_EMAIL` | `BUYER_TEST_PASSWORD` |
| Seller | `SELLER_TEST_EMAIL` | `SELLER_TEST_PASSWORD` |

**Important:** Replace these placeholders with working test account credentials before publishing. Never publish production passwords or sensitive credentials.

## 🚀 Installation & Setup

### Prerequisites
- Node.js
- npm
- MongoDB Atlas account
- Stripe account
- Google Gemini API key

### 1. Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

### 2. Setup Backend

```bash
cd server
npm install
```

Configure the backend environment variables using the project's `.env.example` file.

Start the backend:

```bash
npm run dev
```

### 3. Setup Frontend

Open another terminal:

```bash
cd client
npm install
```

Configure the frontend environment variables using its `.env.example` file.

Start the frontend:

```bash
npm run dev
```

```

## 🔒 Security

- JWT verification on protected APIs.
- Role-based authorization.
- Server-side resource ownership validation.
- Seller approval enforcement.
- Protected administrative operations.
- Server-side payment verification.
- Environment-based secret management.



## 👨‍💻 Author

**Sady Chowdhury**

- GitHub: https://github.com/sadyforge

---

⭐ If you find this project interesting, feel free to explore the repository and its features.