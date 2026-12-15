CREATE TABLE IF NOT EXISTS profiles (
 id bigint PRIMARY KEY, username text, role text NOT NULL CHECK(role IN ('player','clan','organizer')),
 name text NOT NULL, region text NOT NULL, rank text NOT NULL, bio text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS blocks (
 actor bigint NOT NULL, target bigint REFERENCES profiles(id) NOT NULL,
 PRIMARY KEY(actor,target), CHECK(actor<>target)
);
CREATE TABLE IF NOT EXISTS reports (
 actor bigint NOT NULL, target bigint REFERENCES profiles(id) NOT NULL,
 reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor,target), CHECK(actor<>target)
);
