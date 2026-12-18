CREATE TABLE "password_recovery" (
  "userId" UUID PRIMARY KEY,
  "tokenHash" CHAR(64) NOT NULL,
  "userVersion" INTEGER NOT NULL,
  "requestedAt" TIMESTAMPTZ(3) NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "password_recovery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "password_recovery_tokenHash_key" ON "password_recovery"("tokenHash");
