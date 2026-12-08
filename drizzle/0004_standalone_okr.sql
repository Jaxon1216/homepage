-- Existing objectives keep their IDs and inherit the exact dates of their original cycles.
ALTER TABLE okr_objectives ADD COLUMN owner_id text;
--> statement-breakpoint
UPDATE okr_objectives AS o SET owner_id = c.owner_id FROM okr_cycles AS c WHERE c.id = o.cycle_id;
--> statement-breakpoint
ALTER TABLE okr_objectives ALTER COLUMN owner_id SET NOT NULL;
--> statement-breakpoint
ALTER TABLE okr_objectives ALTER COLUMN cycle_id DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE okr_objectives ADD CONSTRAINT okr_objectives_owner_id_user_id_fk FOREIGN KEY (owner_id) REFERENCES "user" (id);
--> statement-breakpoint
ALTER TABLE okr_cycles ADD CONSTRAINT okr_cycles_id_owner_unique UNIQUE (id, owner_id);
--> statement-breakpoint
ALTER TABLE okr_objectives ADD CONSTRAINT okr_objectives_cycle_owner_fk FOREIGN KEY (cycle_id, owner_id) REFERENCES okr_cycles (id, owner_id);
--> statement-breakpoint
ALTER TABLE okr_objectives DROP CONSTRAINT okr_objectives_cycle_id_okr_cycles_id_fk;
--> statement-breakpoint
CREATE INDEX okr_objectives_owner_idx ON okr_objectives (owner_id);
--> statement-breakpoint
ALTER TABLE okr_objectives ADD CONSTRAINT okr_standalone_dates CHECK (cycle_id IS NOT NULL OR (start_date IS NOT NULL AND end_date IS NOT NULL));
--> statement-breakpoint
-- Older grouped writers provide only cycle_id. The composite FK also protects against
-- concurrent owner changes to either the objective or its cycle.
CREATE FUNCTION inherit_okr_objective_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT c.owner_id INTO NEW.owner_id FROM okr_cycles AS c WHERE c.id = NEW.cycle_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cycle not found' USING ERRCODE = '23503', CONSTRAINT = 'okr_objectives_cycle_owner_fk';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER inherit_okr_objective_owner BEFORE INSERT OR UPDATE OF cycle_id, owner_id ON okr_objectives
FOR EACH ROW WHEN (NEW.cycle_id IS NOT NULL AND NEW.owner_id IS NULL) EXECUTE FUNCTION inherit_okr_objective_owner();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION check_okr_schedule() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  cycle_id_to_check uuid;
  cycle_start date;
  cycle_end date;
  objective_id_to_check uuid;
  objective_start date;
  objective_end date;
BEGIN
  IF TG_TABLE_NAME = 'okr_cycles' THEN
    cycle_id_to_check := NEW.id;
    cycle_start := NEW.start_date;
    cycle_end := NEW.end_date;
  ELSE
    IF TG_TABLE_NAME = 'okr_key_results' THEN
      -- Give concurrent date edits a common row version, including at REPEATABLE READ.
      -- A title-only update does not invoke either objective trigger.
      UPDATE okr_objectives AS o SET title = o.title WHERE o.id = NEW.objective_id
      RETURNING o.id, o.cycle_id, o.start_date, o.end_date
      INTO objective_id_to_check, cycle_id_to_check, objective_start, objective_end;
    ELSIF TG_TABLE_NAME = 'okr_objectives' THEN
      objective_id_to_check := NEW.id;
      cycle_id_to_check := NEW.cycle_id;
      objective_start := NEW.start_date;
      objective_end := NEW.end_date;
    ELSE
      cycle_id_to_check := NEW.cycle_id;
    END IF;

    IF cycle_id_to_check IS NULL THEN
      IF EXISTS (SELECT 1 FROM okr_key_results AS k WHERE k.objective_id = objective_id_to_check
                 AND k.due_date NOT BETWEEN objective_start AND objective_end) THEN
        RAISE EXCEPTION 'Key result is outside its objective'
          USING ERRCODE = '23514', CONSTRAINT = 'okr_kr_objective_bounds';
      END IF;
      RETURN NULL;
    END IF;

    UPDATE okr_cycles AS c SET title = c.title WHERE c.id = cycle_id_to_check
    RETURNING c.start_date, c.end_date INTO cycle_start, cycle_end;
  END IF;

  IF EXISTS (
    SELECT 1 FROM okr_objectives AS o WHERE o.cycle_id = cycle_id_to_check
      AND (o.start_date < cycle_start OR o.end_date > cycle_end)
  ) THEN
    RAISE EXCEPTION 'Objective is outside its cycle'
      USING ERRCODE = '23514', CONSTRAINT = 'okr_objective_cycle_bounds';
  END IF;
  IF EXISTS (
    SELECT 1 FROM okr_key_results AS k JOIN okr_objectives AS o ON o.id = k.objective_id
    WHERE o.cycle_id = cycle_id_to_check
      AND k.due_date NOT BETWEEN COALESCE(o.start_date, cycle_start) AND COALESCE(o.end_date, cycle_end)
  ) THEN
    RAISE EXCEPTION 'Key result is outside its objective'
      USING ERRCODE = '23514', CONSTRAINT = 'okr_kr_objective_bounds';
  END IF;
  IF EXISTS (
    SELECT 1 FROM okr_reviews AS r WHERE r.cycle_id = cycle_id_to_check
      AND (r.period_start < cycle_start OR r.period_end > cycle_end OR r.period_start > r.period_end)
  ) THEN
    RAISE EXCEPTION 'Review is outside its cycle'
      USING ERRCODE = '23514', CONSTRAINT = 'okr_review_cycle_bounds';
  END IF;
  RETURN NULL;
END;
$$;
