#!/bin/bash
# STAMP watchdog — checks backend + frontend, restarts if unhealthy
# Runs via cron every 3 minutes

LOG=</path/to/home>/stamp/logs/stamp_watchdog.log
BACKEND_URL=http://127.0.0.1:8001/api/health
FRONTEND_URL=http://127.0.0.1:8080/pipeline
BACKEND_START=</path/to/home>/kxc/targeting-peptide/stamp-targeted-peptide-platform/scripts/ops/start_backend.sh
MAX_RESTARTS=3
COOLDOWN_FILE=/tmp/stamp_watchdog_cooldown

TS=$(date '+%Y-%m-%d %H:%M:%S')

# Cooldown: skip if restarted too many times in last 10 min
if [ -f "$COOLDOWN_FILE" ]; then
    LAST=$(cat "$COOLDOWN_FILE")
    NOW=$(date +%s)
    COUNT=$(echo "$LAST" | awk -v now="$NOW" '{if(now-$2<600) print $1}')
    if [ "${COUNT:-0}" -ge "$MAX_RESTARTS" ]; then
        echo "[$TS] COOLDOWN active (${COUNT} restarts in 10min), skipping" >> "$LOG"
        exit 0
    fi
fi

# Check backend
BE_CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$BACKEND_URL" 2>/dev/null)
if [ "$BE_CODE" = "200" ]; then
    BE_STATUS="healthy"
    BE_ACTION="none"
else
    BE_STATUS="unhealthy(${BE_CODE})"
    # Restart: kill old uvicorn, start new
    pkill -f 'uvicorn app.main:app --host 0.0.0.0 --port 8001' 2>/dev/null
    sleep 2
    bash "$BACKEND_START" >> "$LOG" 2>&1
    BE_ACTION="restarted"
    echo "$(( ${COUNT:-0} + 1 )) $(date +%s)" > "$COOLDOWN_FILE"
fi

# Check frontend
FE_CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$FRONTEND_URL" 2>/dev/null)
if [ "$FE_CODE" = "200" ]; then
    FE_STATUS="healthy"
    FE_ACTION="none"
else
    FE_STATUS="unhealthy(${FE_CODE})"
    docker restart stamp-frontend >> "$LOG" 2>&1
    FE_ACTION="restarted"
    echo "$(( ${COUNT:-0} + 1 )) $(date +%s)" > "$COOLDOWN_FILE"
fi

echo "[$TS] backend=$BE_STATUS action=$BE_ACTION | frontend=$FE_STATUS action=$FE_ACTION" >> "$LOG"
