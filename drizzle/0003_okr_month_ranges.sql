ALTER TABLE "okr_objectives" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "okr_objectives" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "okr_cycles" ADD CONSTRAINT "okr_cycle_dates" CHECK ("okr_cycles"."start_date" <= "okr_cycles"."end_date" AND
    ("okr_cycles"."period_type" <> 'multi_month' OR (EXTRACT(DAY FROM "okr_cycles"."start_date") = 1 AND EXTRACT(DAY FROM ("okr_cycles"."end_date" + 1)) = 1)));--> statement-breakpoint
ALTER TABLE "okr_objectives" ADD CONSTRAINT "okr_objective_months" CHECK (("okr_objectives"."start_date" IS NULL AND "okr_objectives"."end_date" IS NULL) OR
    ("okr_objectives"."start_date" IS NOT NULL AND "okr_objectives"."end_date" IS NOT NULL AND "okr_objectives"."start_date" <= "okr_objectives"."end_date"
     AND EXTRACT(DAY FROM "okr_objectives"."start_date") = 1 AND EXTRACT(DAY FROM ("okr_objectives"."end_date" + 1)) = 1));
--> statement-breakpoint
CREATE FUNCTION check_okr_schedule() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  cycle_id_to_check uuid;
  cycle_start date;
  cycle_end date;
BEGIN
  IF TG_TABLE_NAME = 'okr_cycles' THEN
    cycle_id_to_check := NEW.id;
    cycle_start := NEW.start_date;
    cycle_end := NEW.end_date;
  ELSE
    IF TG_TABLE_NAME = 'okr_key_results' THEN
      SELECT o.cycle_id INTO cycle_id_to_check
      FROM okr_objectives AS o WHERE o.id = NEW.objective_id FOR SHARE;
    ELSE
      cycle_id_to_check := NEW.cycle_id;
    END IF;
    -- All date writes in a cycle must conflict, including two children in different
    -- tables. A new row version also prevents write skew at REPEATABLE READ. Updating
    -- only title preserves the data and does not fire the cycle date trigger.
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
--> statement-breakpoint
CREATE TRIGGER check_cycle_schedule AFTER UPDATE OF start_date, end_date ON okr_cycles
FOR EACH ROW EXECUTE FUNCTION check_okr_schedule();
--> statement-breakpoint
CREATE TRIGGER check_objective_schedule AFTER INSERT OR UPDATE OF cycle_id, start_date, end_date ON okr_objectives
FOR EACH ROW EXECUTE FUNCTION check_okr_schedule();
--> statement-breakpoint
CREATE TRIGGER check_kr_schedule AFTER INSERT OR UPDATE OF objective_id, due_date ON okr_key_results
FOR EACH ROW EXECUTE FUNCTION check_okr_schedule();
--> statement-breakpoint
CREATE TRIGGER check_review_schedule AFTER INSERT OR UPDATE OF cycle_id, period_start, period_end ON okr_reviews
FOR EACH ROW EXECUTE FUNCTION check_okr_schedule();
