#!/usr/bin/env node
// Opens the demo on this computer: npx github:pietrolizziodev/live-earth-globe [--port 8080]
import { serve } from '../scripts/serve.mjs';
const at = process.argv.indexOf('--port');
const port = at > 0 ? Number(process.argv[at + 1]) : 8080;
if (process.argv.includes('--help') || !Number.isInteger(port) || port < 0 || port > 65535) { console.log('Usage: live-earth-globe [--port <number>]   (default 8080)'); process.exit(process.argv.includes('--help') ? 0 : 1); }
try { console.log('Open ' + (await serve(port)).url + '\nPress Ctrl+C to stop.'); } catch (e) { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy: try --port ${port + 1}` : e.message); process.exit(1); }
