#!/bin/sh
# Start Wortschatz, or just open it in the browser if it's already running.
PORT=5173
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Wortschatz is already running at http://localhost:$PORT (opening it)."
  echo "To stop it, press Ctrl+C in the terminal where it was started."
  open "http://localhost:$PORT"
else
  exec vite --port $PORT --strictPort --open
fi
