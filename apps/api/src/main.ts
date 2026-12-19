import "reflect-metadata";
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
@Controller("health")
class Health {
  @Get() health() {
    return { status: "ok", stage: "preview" };
  }
}
@Module({ controllers: [Health] })
class AppModule {}
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api/v1");
  SwaggerModule.setup(
    "docs",
    app,
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle("Legacy Esports").setVersion("1").build(),
    ),
  );
  await app.listen(4100, "127.0.0.1");
}
void bootstrap();
