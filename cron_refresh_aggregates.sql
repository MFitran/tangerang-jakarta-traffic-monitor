-- ====================================================================
-- Automated Refresh for Materialized View: public.traffic_aggregates
-- Using Supabase's native pg_cron extension
-- ====================================================================

-- 1. Enable the pg_cron extension (built-in on Supabase)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- 2. (Optional) Remove existing job if you want to reschedule it
SELECT cron.unschedule('refresh-traffic-aggregates-job')
WHERE EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'refresh-traffic-aggregates-job'
);

-- 3. Schedule the refresh job
-- Choose ONE schedule below that matches how often you fetch traffic data:

-- OPTION A: Every hour at minute 5 (Recommended if TomTom fetches hourly)
SELECT cron.schedule(
    'refresh-traffic-aggregates-job',
    '5 * * * *',
    $$REFRESH MATERIALIZED VIEW CONCURRENTLY public.traffic_aggregates;$$
);

-- OPTION B: Every 15 minutes (Uncomment if you collect data every quarter hour)
-- SELECT cron.schedule(
--     'refresh-traffic-aggregates-job',
--     '*/15 * * * *',
--     $$REFRESH MATERIALIZED VIEW CONCURRENTLY public.traffic_aggregates;$$
-- );

-- ====================================================================
-- USEFUL MONITORING QUERIES
-- ====================================================================

-- View all active cron jobs:
-- SELECT * FROM cron.job;

-- View recent execution history & status:
-- SELECT jobid, runid, job_pid, status, return_message, start_time, end_time 
-- FROM cron.job_run_details 
-- ORDER BY start_time DESC 
-- LIMIT 10;

-- To pause or delete the job:
-- SELECT cron.unschedule('refresh-traffic-aggregates-job');
