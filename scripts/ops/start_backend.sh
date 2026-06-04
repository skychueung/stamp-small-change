#!/bin/bash
# Start STAMP backend uvicorn (called by watchdog and @reboot cron)
cd </path/to/home>/kxc/targeting-peptide/stamp-targeted-peptide-platform/backend
nohup /usr/bin/python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8001 \
  >> </path/to/home>/stamp/logs/backend.log 2>&1 &
echo "[$(date '+%Y-%m-%d %H:%M:%S')] backend started pid=$!"
