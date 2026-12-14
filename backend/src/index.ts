import { createApp } from './app.js';
import { env } from './config/env.js';
import { runMissingUpdateCheck } from './services/missingUpdateMonitor.js';

const app = createApp();

// Missing-update monitor runs every 10 s per FF-SDD-001 §5.3
const monitorTimer = setInterval(() => {
  runMissingUpdateCheck();
}, 10_000);
monitorTimer.unref();

app.listen(env.port, () => {
  console.log(`FleetFlow backend listening on http://localhost:${env.port}`);
});
