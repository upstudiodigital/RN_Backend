import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { allowedOrigins } from "./modules/identity/presentation/config";
import { SafeExceptionFilter } from "./shared/infrastructure/safe-exception.filter";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: allowedOrigins(), credentials: true });
  app.use(helmet());
  app.use(cookieParser());
  app.useGlobalFilters(new SafeExceptionFilter());
  app.setGlobalPrefix("api/v1");
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT inválida");
  await app.listen(
    port,
    process.env.HOST ?? (process.env.VERCEL ? "0.0.0.0" : "127.0.0.1"),
  );
}

void bootstrap().catch(() => {
  console.error("Falha ao iniciar API. Verifique a configuração do ambiente.");
  process.exitCode = 1;
});
