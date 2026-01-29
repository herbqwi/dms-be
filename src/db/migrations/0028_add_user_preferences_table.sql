CREATE TABLE IF NOT EXISTS "user_preferences" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL UNIQUE REFERENCES "user"("id") ON DELETE CASCADE,
  "language" text NOT NULL DEFAULT 'en',
  "font_size" text NOT NULL DEFAULT 'medium',
  "primary_color" text NOT NULL DEFAULT '#3b82f6',
  "theme" text NOT NULL DEFAULT 'system',
  "starred_colors" json NOT NULL DEFAULT '[]',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
