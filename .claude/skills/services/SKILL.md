---
name: services
description: Start, stop, restart or check both local services (the Go backend on 127.0.0.1:8080 and this web app on 127.0.0.1:3000). Use when the user asks to start, stop, restart or check the services, the app, the servers or the backend, or runs /services [start|stop|restart|status].
---

# Services

One script runs both services detached: `scripts/services.sh` (also `npm run services:<cmd>`).

1. Pick the command from the request: `start`, `stop`, `restart` or `status` (default `status`). "Pick up the new code" or "after a merge" means `restart`.
2. Run it in the foreground from this repo, **not** with `run_in_background`. The script detaches the servers itself and returns once they answer:

   ```bash
   cd ~/Documents/repos/job-board-frontend && bash scripts/services.sh <cmd>
   ```

3. Report the script's lines in one or two sentences, including the URLs: web app `http://127.0.0.1:3000`, backend `http://127.0.0.1:8080`.

On failure:

- **"did not come up":** the script printed the last log lines. Read more with `tail -30 .run/backend.log` or `.run/web.log`, and report the cause.
- **"used by another program":** another process owns the port. Name it from `lsof -nP -iTCP:<port> -sTCP:LISTEN`, and ask before stopping it.
- **"build failed":** show the `go build` error.

Servers started this way keep running after this session ends, and they don't block `/restart`.
