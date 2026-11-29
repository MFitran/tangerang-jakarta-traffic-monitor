/*
  SQL Function: get_historical_traffic_timeline
  Description: Server-side aggregation of historical traffic time-series from
               public.v_historical_traffic_analytics across multiple resolutions
               (15-min, hourly, daily, weekly, monthly).
               Returns scalar JSON to bypass PostgREST's default 1,000-row table
               pagination ceiling, ensuring 100% of all chronological rows up to
               today (and beyond) are delivered without truncation.
*/

-- 1. Ensure performance indexes exist on underlying telemetry logs
CREATE INDEX IF NOT EXISTS idx_traffic_logs_fetched_at 
ON public.jakarta_traffic_logs (fetched_at);

CREATE INDEX IF NOT EXISTS idx_traffic_logs_road_id_fetched_at 
ON public.jakarta_traffic_logs (road_id, fetched_at);

-- 2. Drop previous function definition if it used RETURNS TABLE
DROP FUNCTION IF EXISTS public.get_historical_traffic_timeline(text, text, timestamptz, timestamptz);

-- 3. Create the timeline aggregation RPC function returning full JSON
CREATE OR REPLACE FUNCTION public.get_historical_traffic_timeline(
    p_road_name text DEFAULT NULL,
    p_resolution text DEFAULT 'daily',
    p_start_date timestamptz DEFAULT NULL,
    p_end_date timestamptz DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
    v_result json;
BEGIN
    IF p_resolution = '15min' THEN
        SELECT coalesce(json_agg(t), '[]'::json)
        INTO v_result
        FROM (
            SELECT
                to_char(local_date + make_interval(hours => local_hour::int, mins => local_minute::int), 'YYYY-MM-DD HH24:MI') AS bucket_time,
                ROUND(AVG(current_speed)::numeric, 2) AS avg_current_speed,
                ROUND(AVG(congestion_percentage)::numeric, 2) AS avg_congestion,
                ROUND(AVG(free_flow_speed)::numeric, 2) AS avg_free_flow_speed,
                COUNT(*)::bigint AS sample_count
            FROM public.v_historical_traffic_analytics
            WHERE (p_start_date IS NULL OR fetched_at_utc >= p_start_date)
              AND (p_end_date IS NULL OR fetched_at_utc <= p_end_date)
              AND (
                p_road_name IS NULL 
                OR p_road_name = '' 
                OR LOWER(p_road_name) = 'all' 
                OR LOWER(p_road_name) LIKE 'all road%'
                OR road_name = p_road_name
              )
            GROUP BY local_date, local_hour, local_minute
            ORDER BY local_date ASC, local_hour ASC, local_minute ASC
        ) t;
        RETURN v_result;

    ELSIF p_resolution = 'hourly' THEN
        SELECT coalesce(json_agg(t), '[]'::json)
        INTO v_result
        FROM (
            SELECT
                to_char(local_date + make_interval(hours => local_hour::int), 'YYYY-MM-DD HH24:00') AS bucket_time,
                ROUND(AVG(current_speed)::numeric, 2) AS avg_current_speed,
                ROUND(AVG(congestion_percentage)::numeric, 2) AS avg_congestion,
                ROUND(AVG(free_flow_speed)::numeric, 2) AS avg_free_flow_speed,
                COUNT(*)::bigint AS sample_count
            FROM public.v_historical_traffic_analytics
            WHERE (p_start_date IS NULL OR fetched_at_utc >= p_start_date)
              AND (p_end_date IS NULL OR fetched_at_utc <= p_end_date)
              AND (
                p_road_name IS NULL 
                OR p_road_name = '' 
                OR LOWER(p_road_name) = 'all' 
                OR LOWER(p_road_name) LIKE 'all road%'
                OR road_name = p_road_name
              )
            GROUP BY local_date, local_hour
            ORDER BY local_date ASC, local_hour ASC
        ) t;
        RETURN v_result;

    ELSIF p_resolution = 'daily' THEN
        SELECT coalesce(json_agg(t), '[]'::json)
        INTO v_result
        FROM (
            SELECT
                to_char(local_date, 'YYYY-MM-DD') AS bucket_time,
                ROUND(AVG(current_speed)::numeric, 2) AS avg_current_speed,
                ROUND(AVG(congestion_percentage)::numeric, 2) AS avg_congestion,
                ROUND(AVG(free_flow_speed)::numeric, 2) AS avg_free_flow_speed,
                COUNT(*)::bigint AS sample_count
            FROM public.v_historical_traffic_analytics
            WHERE (p_start_date IS NULL OR fetched_at_utc >= p_start_date)
              AND (p_end_date IS NULL OR fetched_at_utc <= p_end_date)
              AND (
                p_road_name IS NULL 
                OR p_road_name = '' 
                OR LOWER(p_road_name) = 'all' 
                OR LOWER(p_road_name) LIKE 'all road%'
                OR road_name = p_road_name
              )
            GROUP BY local_date
            ORDER BY local_date ASC
        ) t;
        RETURN v_result;

    ELSIF p_resolution = 'weekly' THEN
        SELECT coalesce(json_agg(t), '[]'::json)
        INTO v_result
        FROM (
            SELECT
                to_char(date_trunc('week', local_date), 'YYYY-MM-DD') AS bucket_time,
                ROUND(AVG(current_speed)::numeric, 2) AS avg_current_speed,
                ROUND(AVG(congestion_percentage)::numeric, 2) AS avg_congestion,
                ROUND(AVG(free_flow_speed)::numeric, 2) AS avg_free_flow_speed,
                COUNT(*)::bigint AS sample_count
            FROM public.v_historical_traffic_analytics
            WHERE (p_start_date IS NULL OR fetched_at_utc >= p_start_date)
              AND (p_end_date IS NULL OR fetched_at_utc <= p_end_date)
              AND (
                p_road_name IS NULL 
                OR p_road_name = '' 
                OR LOWER(p_road_name) = 'all' 
                OR LOWER(p_road_name) LIKE 'all road%'
                OR road_name = p_road_name
              )
            GROUP BY date_trunc('week', local_date)
            ORDER BY date_trunc('week', local_date) ASC
        ) t;
        RETURN v_result;

    ELSIF p_resolution = 'monthly' THEN
        SELECT coalesce(json_agg(t), '[]'::json)
        INTO v_result
        FROM (
            SELECT
                to_char(date_trunc('month', local_date), 'YYYY-MM') AS bucket_time,
                ROUND(AVG(current_speed)::numeric, 2) AS avg_current_speed,
                ROUND(AVG(congestion_percentage)::numeric, 2) AS avg_congestion,
                ROUND(AVG(free_flow_speed)::numeric, 2) AS avg_free_flow_speed,
                COUNT(*)::bigint AS sample_count
            FROM public.v_historical_traffic_analytics
            WHERE (p_start_date IS NULL OR fetched_at_utc >= p_start_date)
              AND (p_end_date IS NULL OR fetched_at_utc <= p_end_date)
              AND (
                p_road_name IS NULL 
                OR p_road_name = '' 
                OR LOWER(p_road_name) = 'all' 
                OR LOWER(p_road_name) LIKE 'all road%'
                OR road_name = p_road_name
              )
            GROUP BY date_trunc('month', local_date)
            ORDER BY date_trunc('month', local_date) ASC
        ) t;
        RETURN v_result;

    ELSE
        RAISE EXCEPTION 'Invalid resolution: %. Valid options are: 15min, hourly, daily, weekly, monthly', p_resolution;
    END IF;
END;
$$;

-- 4. Grant public read execution permission
GRANT EXECUTE ON FUNCTION public.get_historical_traffic_timeline(text, text, timestamptz, timestamptz) TO anon, authenticated, service_role;

-- 5. Reload PostgREST API schema cache
NOTIFY pgrst, 'reload schema';
