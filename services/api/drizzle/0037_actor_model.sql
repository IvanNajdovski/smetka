-- Record the concrete LLM MODEL next to the provider (2026-09-25, user
-- request): one provider serves many models (OpenRouter: glm-5.2,
-- nemotron-super, dots-3...), and a same-day spot-check found them wildly
-- different in quality. Filled by stamp_row_actor() from the
-- smetka.actor_model session setting set by services/ingest's
-- db.connect(provider).
ALTER TABLE "silver_products" ADD COLUMN "created_by_model" varchar(100), ADD COLUMN "updated_by_model" varchar(100);
--> statement-breakpoint
ALTER TABLE "silver_products_staging" ADD COLUMN "created_by_model" varchar(100), ADD COLUMN "updated_by_model" varchar(100);
--> statement-breakpoint
-- Backfill the model for updates made since provenance landed
-- (2026-09-25 07:03 UTC): each provider ran a single model that whole
-- window (the two OpenRouter test models' rows were reset, clearing their
-- provider). The trigger is disabled so this backfill isn't itself
-- recorded as a change. created_by_model is NOT backfilled — rows were
-- created over many days under changing defaults, so the model isn't known.
ALTER TABLE "silver_products" DISABLE TRIGGER "silver_products_stamp_actor";
--> statement-breakpoint
UPDATE "silver_products" SET "updated_by_model" = CASE "updated_by_provider"
    WHEN 'gemini' THEN 'gemini-3.5-flash-lite'
    WHEN 'openrouter' THEN 'z-ai/glm-5.2:free'
    WHEN 'groq' THEN 'openai/gpt-oss-120b'
    WHEN 'workers_ai' THEN '@cf/qwen/qwen3-30b-a3b-fp8'
  END
  WHERE "updated_by_provider" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "silver_products" ENABLE TRIGGER "silver_products_stamp_actor";
--> statement-breakpoint
CREATE OR REPLACE FUNCTION stamp_row_actor() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  actor uuid := nullif(current_setting('smetka.actor_id', true), '')::uuid;
  provider text := nullif(current_setting('smetka.actor_provider', true), '');
  model text := nullif(current_setting('smetka.actor_model', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, actor);
    NEW.created_by_provider := coalesce(NEW.created_by_provider, provider);
    NEW.created_by_model := coalesce(NEW.created_by_model, model);
    RETURN NEW;
  END IF;
  IF NEW IS NOT DISTINCT FROM OLD THEN
    RETURN NEW;
  END IF;
  NEW.updated_at := now();
  IF NEW.updated_by IS NOT DISTINCT FROM OLD.updated_by THEN
    IF actor IS NOT NULL THEN
      NEW.updated_by := actor;
      NEW.updated_by_provider := provider;
      NEW.updated_by_model := model;
    END IF;
  ELSIF NEW.updated_by_provider IS NOT DISTINCT FROM OLD.updated_by_provider THEN
    -- the writer set updated_by itself (an admin edit) without a provider:
    -- clear the previous automated write's provider/model
    NEW.updated_by_provider := NULL;
    NEW.updated_by_model := NULL;
  END IF;
  RETURN NEW;
END;
$$;
