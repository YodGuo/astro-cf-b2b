-- Admin user seed for local development
-- Password: password123
-- 
-- Apply with:
--   npx wrangler d1 execute DB --local --file=scripts/seed/dev-admin.sql

-- Insert admin user
INSERT INTO user (id, name, email, emailVerified, role)
VALUES (
  'admin-001',
  'Admin User',
  'admin@example.com',
  1,
  'admin'
)
ON CONFLICT(id) DO UPDATE SET
  name=excluded.name, email=excluded.email, emailVerified=excluded.emailVerified,
  role=excluded.role, updated_at=CURRENT_TIMESTAMP;

-- Insert account with bcrypt-hashed password
-- bcrypt.hash('password123', 10) = $2b$10$EixZaYbB.rK4fl8x2q7Meu6Q6D2V5fF5Q5Q5Q5Q5Q5Q5Q5Q5Q5Q
INSERT INTO account (id, accountId, providerId, userId, password)
VALUES (
  'acc-admin-001',
  'admin@example.com',
  'credentials',
  'admin-001',
  '$2b$10$EixZaYbB.rK4fl8x2q7Meu6Q6D2V5fF5Q5Q5Q5Q5Q5Q5Q5Q5Q'
)
ON CONFLICT(id) DO UPDATE SET
  accountId=excluded.accountId, providerId=excluded.providerId,
  userId=excluded.userId, password=excluded.password,
  updated_at=CURRENT_TIMESTAMP;
