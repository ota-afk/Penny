-- Penny on Databricks Free Edition (Coder B, Tier 1). Run once in the SQL editor on your SQL warehouse,
-- then run seed.sql (generated from backend/app/data/seed.json) to load the demo story.
-- Tables and columns follow docs/data-score.md; columns the plan doesn't name are PROPOSED — confirm at 9:45.

CREATE CATALOG IF NOT EXISTS penny;
CREATE SCHEMA IF NOT EXISTS penny.demo;

-- People in Grandpa's circle. half_life is updated by the backend after each face card.
CREATE TABLE IF NOT EXISTS penny.demo.people (
  id STRING, name STRING, role STRING,          -- role: patient | family | caretaker
  relation STRING, parent_id STRING, memory_line STRING,
  half_life DOUBLE, pin STRING, photo_url STRING, greeting_url STRING
);

-- Calls and (Tier 2) visits. A call or visit resets last call and last exposure.
CREATE TABLE IF NOT EXISTS penny.demo.calls (
  id STRING, person_id STRING,
  channel STRING,                                -- app | phone | outgoing | visit
  status STRING,                                 -- ringing | active | ended
  started_at TIMESTAMP, ended_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS penny.demo.facecard_results (
  person_id STRING, result STRING, created_at TIMESTAMP   -- result: free | cued | miss
);

-- Topic phrases only, never transcripts.
CREATE TABLE IF NOT EXISTS penny.demo.topics (
  person_id STRING, topic STRING, call_id STRING, created_at TIMESTAMP
);
CREATE TABLE IF NOT EXISTS penny.demo.recaps (
  call_id STRING, person_id STRING, topic STRING, mood STRING, next_brief STRING, created_at TIMESTAMP
);

-- The Job writes pending nudges here; the backend picks them up every 30 seconds.
CREATE TABLE IF NOT EXISTS penny.demo.nudges (
  id STRING, person_id STRING, status STRING,    -- pending | sent | ignored | called
  window_start STRING, window_end STRING, brief STRING, created_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS penny.demo.schedule_items (
  id STRING, time_of_day STRING, end_time STRING, label STRING,
  type STRING,                                   -- meal | med | walk | appointment | rest | quiet (+ PROPOSED free | facecards | recall)
  med_id STRING, reminder_audio_url STRING
);

CREATE TABLE IF NOT EXISTS penny.demo.meds (
  id STRING, patient_id STRING, rxcui STRING, rxnorm_name STRING, short_name STRING, dose_text STRING,
  photo_url STRING, reminder_audio_url STRING, start_date DATE, active BOOLEAN,
  created_at TIMESTAMP, updated_at TIMESTAMP,
  refill_date DATE, pharmacy_name STRING, pharmacy_phone STRING   -- Tier 2 item 6
);
CREATE TABLE IF NOT EXISTS penny.demo.med_times (med_id STRING, time_of_day STRING);
CREATE TABLE IF NOT EXISTS penny.demo.dose_events (
  med_id STRING, dose_date DATE, status STRING   -- taken | missed (the Done button is Grandpa's own report)
);

CREATE TABLE IF NOT EXISTS penny.demo.screened_calls (
  caller STRING, category STRING, summary STRING, created_at TIMESTAMP   -- category: scam | care team | other
);
CREATE TABLE IF NOT EXISTS penny.demo.recall_results (
  person_id STRING, date DATE, result STRING     -- free | miss | dont_remember; logged only, not scored
);
CREATE TABLE IF NOT EXISTS penny.demo.alerts (
  type STRING, message STRING, created_at TIMESTAMP   -- missed_dose | scam | help | care_team
);

-- Every event the app produces, appended for Genie and the memory map.
CREATE TABLE IF NOT EXISTS penny.demo.events (
  event_type STRING, person_id STRING, payload STRING, ts TIMESTAMP
);

-- The score, same math as backend/app/score/penny_score.py:
--   s = 2^(-days_since_exposure / h);  P = 0.6 * (1 - s) + 0.4 * min(days_since_call / 14, 1)
-- Exposure = the later of the last call (or visit) and the last face card. Never-seen counts as 365 days.
-- Check after seed.sql, at about 3 pm: Theo 0.82, Maya 0.44, Sam 0.02.
CREATE OR REPLACE VIEW penny.demo.v_priority AS
WITH last_call AS (
  SELECT person_id, MAX(started_at) AS t FROM penny.demo.calls WHERE status = 'ended' GROUP BY person_id
),
last_card AS (
  SELECT person_id, MAX(created_at) AS t FROM penny.demo.facecard_results GROUP BY person_id
),
base AS (
  SELECT p.id AS person_id, p.name, p.role, p.half_life,
         -- greatest() skips NULLs, so someone with no face card uses the last call.
         (unix_timestamp(current_timestamp()) - unix_timestamp(greatest(c.t, f.t))) / 86400.0 AS days_since_exposure,
         (unix_timestamp(current_timestamp()) - unix_timestamp(c.t)) / 86400.0 AS days_since_call
  FROM penny.demo.people p
  LEFT JOIN last_call c ON c.person_id = p.id
  LEFT JOIN last_card f ON f.person_id = p.id
  WHERE p.role != 'patient'
),
scored AS (
  SELECT *, POWER(2, -GREATEST(COALESCE(days_since_exposure, 365), 0) / half_life) AS strength FROM base
)
SELECT person_id, name, role, half_life, strength,
       0.6 * (1 - strength) + 0.4 * LEAST(GREATEST(COALESCE(days_since_call, 365), 0) / 14, 1) AS priority,
       CASE WHEN strength >= 0.7 THEN 'Knows you well'
            WHEN strength >= 0.4 THEN 'Could use a call'
            ELSE 'Needs a call soon' END AS label,
       days_since_call
FROM scored;
