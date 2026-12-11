// One-time setup: creates server/.env with a freshly generated JWT secret.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const example = path.join(root, 'server', '.env.example');
const target = path.join(root, 'server', '.env');

if (fs.existsSync(target)) {
  console.log('server/.env already exists, leaving it alone.');
} else {
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(target, fs.readFileSync(example, 'utf8').replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`));
  console.log('Created server/.env with a new JWT secret.');
}

console.log(`
Next:
  1. Start MongoDB:   docker compose up -d      (or put an Atlas URI in server/.env)
  2. Start the app:   npm run dev               (client on :5173, API on :5000)
  3. Sign in with the demo account: alex@collabo.dev / password123
`);
