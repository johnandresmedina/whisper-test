import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { APP_OPTIONS, configureApp } from './app.setup.js';

async function bootstrap() {
  const port = Number(process.env.PORT) || 4173;
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    ...APP_OPTIONS,
    logger: ['warn', 'error'],
  });

  configureApp(app);

  try {
    await app.listen(port, '127.0.0.1');
    console.log(`Transcriber is ready at http://localhost:${port}`);
  } catch (err) {
    const inUse = (err as NodeJS.ErrnoException).code === 'EADDRINUSE';
    console.error(inUse ? `Port ${port} is in use. Try: PORT=${port + 1} pnpm start` : err);
    process.exit(1);
  }
}

await bootstrap();
