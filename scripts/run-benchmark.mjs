import { createServer } from 'vite';

const server = await createServer({
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  await server.ssrLoadModule('/scripts/benchmark.ts');
} finally {
  await server.close();
}
