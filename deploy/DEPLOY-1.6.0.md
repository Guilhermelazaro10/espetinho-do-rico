# Deploy da versão 1.6.0

Visual novo do cardápio do cliente e do login, e as correções de dinheiro,
fila offline e PIN. O que mudou está no `CHANGELOG.md`.

## 1. Quando fazer

**Com a loja fechada e o caixa fechado.** O serviço reinicia e cada aparelho
precisa recarregar o app uma vez.

## 2. O banco

Uma migration, só **aditiva**: `20261229120000_chave_envio` cria a coluna
`chave_envio` (vazia nos registros antigos) e um índice único em `pedidos`,
`pagamentos` e `movimentos_caixa`. Nada é apagado nem reescrito.

A partir desta versão o `atualizar.sh` copia o banco para
`/opt/espetinho/data/backups/` e **confere a cópia** antes de toda migration. Se
o backup falhar, ele para e a loja segue na versão anterior. Ficam os 10 últimos.

## 3. Atualizar a VPS

Depois da CI verde na `main`. O `git pull` vem antes, separado, porque é ele que
traz o `atualizar.sh` com o backup:

```bash
cd /opt/espetinho && sudo git pull --ff-only && sudo bash deploy/atualizar.sh
```

Tem que aparecer `==> Backup do banco: ...` e, no fim, `==> Atualizado e no ar`.

## 4. Conferir

1. `curl -s https://espetinhodorico.com/health` mostra `"versao":"1.6.0"`.
2. Recarregue o app em cada aparelho e entre com PIN de gerente e de garçom.
   **Os PINs de instalação (1111 e 9999) não podem entrar.** Se entrarem, troque
   em Equipe na hora.
3. Mesa de teste: lance 1 item, receba um valor parcial e cancele a comanda. A
   tela diz quanto devolver e, no Caixa, entrada e saída se anulam.
4. No celular, pelo 4G: abra `/cardapio`, monte um pedido e confira o total.

## 5. Avisar a equipe

- Garçom que trocar o próprio PIN usa **4 ou 5 dígitos**; 6 é só do gerente. Os
  PINs atuais continuam valendo.
- Pedido que não entrou aparece no topo da tela do garçom, com o motivo e os
  botões "Tentar de novo" e "Descartar".
- Quem usa o **APK** segue com a versão antiga até instalar um novo
  (`frontend/CONSTRUIR-APK.md`). Enquanto isso, use o navegador.

## 6. Voltar atrás

A versão 1.5.0 funciona com o banco já migrado: **volte só o código**, não o
banco (restaurar a cópia apagaria as vendas feitas depois dela).

```bash
# no PC (o commit da 1.6.0 é o que está na main)
git checkout main && git pull && git revert --no-edit <commit-da-1.6.0>
```

Antes do `git push`, traga de volta a pasta da migration, que o revert remove (o
Prisma precisa dela para reconhecer o banco):

```bash
git checkout <commit-da-1.6.0> -- backend/prisma/migrations/20261229120000_chave_envio
git commit --amend --no-edit && git push origin main

# na VPS
cd /opt/espetinho && sudo bash deploy/atualizar.sh
```

Só se o banco estragar, restaure a cópia, com tudo parado:

```bash
sudo systemctl stop pdv; sudo systemctl stop litestream 2>/dev/null
cd /opt/espetinho/data && sudo mv pdv.db pdv-com-problema.db && sudo rm -f pdv.db-wal pdv.db-shm
sudo cp backups/pdv-AAAAMMDD-HHMMSS.db pdv.db && sudo chown espetinho:espetinho pdv.db
sudo systemctl start pdv; sudo systemctl start litestream 2>/dev/null
```
