-- Schedule this statement as a Databricks SQL task after setup.sql and seed.sql.
INSERT INTO penny.demo.nudges
    (id, person_id, status, window_start, window_end, brief, created_at)
WITH next_slot AS (
  SELECT time_of_day, end_time
  FROM penny.demo.schedule_items
  WHERE type = 'free'
  -- Slots still ahead today sort first (false < true); after the last one ends, offer the first (tomorrow).
  ORDER BY end_time <= date_format(from_utc_timestamp(current_timestamp(), 'America/Los_Angeles'), 'HH:mm'), time_of_day
  LIMIT 1
), latest_topic AS (
  SELECT first(topic) AS topic FROM (
    SELECT topic FROM penny.demo.topics ORDER BY created_at DESC LIMIT 1
  )
), candidate AS (
  SELECT p.person_id
  FROM penny.demo.v_priority p
  WHERE p.role = 'family' AND p.priority > 0.5
    AND NOT EXISTS (
      SELECT 1 FROM penny.demo.nudges n
      WHERE n.person_id = p.person_id AND n.created_at >= current_timestamp() - INTERVAL 24 HOURS
    )
  ORDER BY p.priority DESC, p.person_id
  LIMIT 1
)
SELECT uuid(), c.person_id, 'pending', s.time_of_day, s.end_time,
       coalesce(concat('Ask about ', t.topic), 'Ask about a favorite memory'), current_timestamp()
FROM candidate c CROSS JOIN next_slot s CROSS JOIN latest_topic t;
