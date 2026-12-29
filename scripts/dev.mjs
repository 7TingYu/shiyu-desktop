import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import electronPath from 'electron';

const server = await createServer({
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
});
await server.listen();

const url = 'http://127.0.0.1:5173';
const child = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_DEV_SERVER_URL: url,
    SHIYU_DEV: '1',
  },
});

const shutdown = async (code = 0) => {
  try {
    await server.close();
  } catch {
    // ignore
  }
  process.exit(code);
};

child.on('exit', (code) => shutdown(code ?? 0));
process.on('SIGINT', () => {
  child.kill();
  shutdown(0);
});
process.on('SIGTERM', () => {
  child.kill();
  shutdown(0);
});
