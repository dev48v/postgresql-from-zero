Day 31 - Every minute, somewhere on Earth, the ground moves. This dashboard listens. PostgreSQL + USGS + a haversine formula in pure SQL.


🚀TechFromZero Series - PostgreSQLFromZero


🌐 Try it live: https://postgresql-from-zero.vercel.app


This isn't a Hello World. It's a real time-series tracker:
📐 USGS GeoJSON → UPSERT-by-id ingester → PostgreSQL 16 → React + Leaflet


🔗 The full code (with step-by-step commits you can follow):
https://github.com/dev48v/postgresql-from-zero


🧱 What I built (step by step):

1️⃣ Schema + composite btree indexes — (event_time DESC, magnitude DESC) satisfies WHERE + ORDER BY from the index alone, no sort step

2️⃣ USGS GeoJSON client — typed Feature interface, 10s AbortSignal timeout, four feeds (hour/day/week/month)

3️⃣ Bulk UPSERT via UNNEST — 13 parallel arrays, ON CONFLICT (id) DO UPDATE — re-ingesting the same feed is idempotent and survives USGS revisions

4️⃣ 60s polling loop — backfill from all_week on cold start, then tick all_hour every minute; logs inserted vs updated via RETURNING (xmax = 0)

5️⃣ Time + bbox query routes — parametrised everything (no string concat); filter by hours window, min magnitude, optional bbox

6️⃣ Haversine distance in pure SQL — no PostGIS dependency; radians + asin + power straight in the SELECT, sorted by closest first

7️⃣ Live Leaflet map — CircleMarker sized exponentially with magnitude (energy release IS exponential), CARTO dark tiles, auto-fit on first load only

8️⃣ Stats panel + SVG histogram — magnitude buckets via floor(mag) GROUP BY, zero charting deps, ~30 lines of SVG vs a 100KB library


💡 Every file has detailed comments explaining WHY, not just what. Written for any beginner who wants to learn PostgreSQL by reading real code — with full clarity on each step.

👉 If you're a beginner learning PostgreSQL, clone it and read the commits one by one. Each commit = one concept. Each file = one lesson. Built from scratch, so nothing is hidden.

🔥 This is Day 31 of a 50-day series. A new technology every day. Follow along!

🌐 See all days: https://dev48v.infy.uk/techfromzero.php

#TechFromZero #Day31 #PostgreSQL #LearnByDoing #OpenSource #BeginnerGuide #100DaysOfCode #CodingFromScratch
