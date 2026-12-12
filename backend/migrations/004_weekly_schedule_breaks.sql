BEGIN;

ALTER TABLE doctor_schedules
  ADD COLUMN break_start TIME,
  ADD COLUMN break_end TIME,
  ADD CONSTRAINT doctor_schedules_break_check CHECK (
    (break_start IS NULL AND break_end IS NULL)
    OR (break_start IS NOT NULL AND break_end IS NOT NULL
        AND start_time < break_start AND break_start < break_end AND break_end < end_time)
  );

COMMIT;
