-- Chave que o aparelho gera por envio: o mesmo envio repetido grava uma vez só.
-- AlterTable
ALTER TABLE "movimentos_caixa" ADD COLUMN "chave_envio" TEXT;

-- AlterTable
ALTER TABLE "pagamentos" ADD COLUMN "chave_envio" TEXT;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN "chave_envio" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "movimentos_caixa_chave_envio_key" ON "movimentos_caixa"("chave_envio");

-- CreateIndex
CREATE UNIQUE INDEX "pagamentos_chave_envio_key" ON "pagamentos"("chave_envio");

-- CreateIndex
CREATE UNIQUE INDEX "pedidos_chave_envio_key" ON "pedidos"("chave_envio");
