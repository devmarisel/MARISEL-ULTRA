import 'dotenv/config';
import { tsImport } from 'tsx/esm/api';

// Production & Node.js hosting entry point for MARISEL-X ULTRA
// Defaults to production mode if NODE_ENV is not explicitly set to development
if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'production';
}

await tsImport('./server.ts', import.meta.url);
