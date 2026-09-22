# Phase 16A Step 1 — Authentication & Session Architecture

## 1. Executive Summary
Phase 16A Step 1 establishes a server-authoritative authentication foundation for Pehnawa ERP. The system enforces user identity verification, secure password hashing (`bcrypt`), access JWT emission (`15 min`), and server-side PostgreSQL session tracking using SHA-256 hashed refresh tokens (`Session` table).

---

## 2. Architecture & Data Flow

```
   ┌───────────────────────────────────────────────────────────┐
   │                     Frontend Client                       │
   │  - Access JWT stored in memory                            │
   │  - Authorization: Bearer <jwt> injected on API calls      │
   │  - Refresh token stored in HttpOnly, SameSite=Lax Cookie  │
   └───────────────┬───────────────────────────▲───────────────┘
                   │                           │
            HTTP Request                  401 / Auth Token
                   │                           │
   ┌───────────────▼───────────────────────────┴───────────────┐
   │                   Express Backend API                     │
   │                                                           │
   │  1. requireAuth Middleware                                │
   │     ├── Decodes JWT (extracts sub: userId, sid: sessionId)│
   │     └── Queries PostgreSQL Session table                   │
   │                                                           │
   │  2. Session Validation Criteria                           │
   │     ├── revokedAt == null                                 │
   │     ├── expiresAt > NOW()                                 │
   │     └── user.isActive == true                             │
   │                                                           │
   │  3. Token Refresh Flow (/api/auth/refresh)                │
   │     ├── Reads raw refresh token from HttpOnly cookie       │
   │     ├── Hashes raw token with SHA-256                    │
   │     ├── Matches against Session.tokenHash in PostgreSQL   │
   │     └── Issues new short-lived Access JWT                  │
   └───────────────┬───────────────────────────▲───────────────┘
                   │                           │
               Prisma ORM                 Data Return
                   │                           │
   ┌───────────────▼───────────────────────────┴───────────────┐
   │                  PostgreSQL Database                      │
   │  - User Table (id, username, passwordHash, role, isActive)│
   │  - Session Table (id, userId, tokenHash, expiresAt, ...)  │
   └───────────────────────────────────────────────────────────┘
```

---

## 3. Database Schema (`prisma/schema.prisma`)

```prisma
enum UserRole {
  ADMIN
  ACCOUNTANT
  INVENTORY_MANAGER
  VIEWER
}

model User {
  id           String    @id @default(uuid())
  username     String    @unique
  passwordHash String
  name         String
  role         UserRole  @default(VIEWER)
  isActive     Boolean   @default(true)
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt
  sessions     Session[]

  @@map("users")
}

model Session {
  id        String    @id @default(uuid())
  userId    String
  user      User      @onDelete: Cascade, references: [id])
  tokenHash String    @unique
  expiresAt DateTime
  revokedAt DateTime?
  lastUsedAt DateTime @default(now())
  createdAt DateTime  @default(now())

  @@index([userId])
  @@index([tokenHash])
  @@map("sessions")
}
```

---

## 4. Key Endpoints

| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `POST` | `/api/auth/login` | Authenticates username/password, creates DB Session, returns short-lived JWT, sets `refreshToken` HttpOnly cookie. | No |
| `POST` | `/api/auth/refresh` | Validates `refreshToken` cookie against DB `Session.tokenHash`, issues new access JWT. | Cookie |
| `POST` | `/api/auth/logout` | Revokes current DB session (`revokedAt = NOW()`) and clears HttpOnly cookie. | Yes |
| `GET` | `/api/auth/me` | Returns sanitized current user profile. | Yes |

---

## 5. Security Invariants
1. **Plaintext Refresh Tokens Never Persisted:** PostgreSQL stores ONLY SHA-256 `tokenHash`.
2. **Short-Lived Access JWT:** Access tokens expire in 15 minutes and live exclusively in frontend memory.
3. **Instant Revocation Support:** Every protected request validates `sid` against the live PostgreSQL `Session` table.
4. **Idempotent Server Bootstrap:** Admin account (`admin`) is safely bootstrapped on startup if not existing.
5. **Interceptor Loop Guard:** Frontend single-retry logic prevents infinite 401 refresh retry loops.
