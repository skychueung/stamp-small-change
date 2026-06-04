#!/bin/bash
# STAMP one-shot status check

echo "====== STAMP STATUS $(date '+%Y-%m-%d %H:%M:%S') ======"
echo "host: $(hostname)  user: $(whoami)"
echo ""

check_http() {
    local label=$1 url=$2
    local code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$url" 2>/dev/null)
    if [ "$code" = "200" ]; then
        echo "  ✓ $label → $code"
    else
        echo "  ✗ $label → ${code:-timeout}"
    fi
}

echo "--- HTTP ---"
check_http "frontend /"         http://127.0.0.1:8080/
check_http "frontend /pipeline" http://127.0.0.1:8080/pipeline
check_http "backend /health"    http://127.0.0.1:8001/api/health
check_http "queue health"       http://127.0.0.1:8001/api/health/queue
check_http "resources health"   http://127.0.0.1:8001/api/health/resources

echo ""
echo "--- BACKEND PROCESS ---"
if pgrep -f 'uvicorn app.main:app --host 0.0.0.0 --port 8001' > /dev/null; then
    echo "  ✓ uvicorn running (pid=$(pgrep -f 'uvicorn app.main:app --host 0.0.0.0 --port 8001'))"
else
    echo "  ✗ uvicorn NOT running"
fi

echo ""
echo "--- FRONTEND DOCKER ---"
docker ps --filter name=stamp-frontend --format '  {{.Names}}  {{.Status}}  restart={{.}}' 2>/dev/null || true
docker inspect -f '  stamp-frontend restart={{.HostConfig.RestartPolicy.Name}}  status={{.State.Status}}' stamp-frontend 2>/dev/null || echo "  ✗ stamp-frontend container not found"

echo ""
echo "--- DISK ---"
df -h </path/to/home> | tail -1

echo ""
echo "--- RECENT WATCHDOG LOG (last 10) ---"
tail -n 10 </path/to/home>/stamp/logs/stamp_watchdog.log 2>/dev/null || echo "  (no log yet)"
