ALTER TABLE "users" ADD COLUMN "employee" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "teams" (
  "id" UUID NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "team_members" (
  "teamId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  CONSTRAINT "team_members_pkey" PRIMARY KEY ("teamId", "userId"),
  CONSTRAINT "team_members_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "team_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "teams_name_key" ON "teams" ("name");
CREATE INDEX "team_members_userId_idx" ON "team_members" ("userId");
