# Deploy da versão 1.7.0

Visual novo das telas da equipe. O que mudou está no `CHANGELOG.md`. Não muda
preço, conta, caixa nem permissão, e **não tem migration**.

## 1. Quando fazer

**Com a loja fechada.** O serviço reinicia e cada aparelho precisa recarregar o
app uma vez.

## 2. Atualizar a VPS

Depois da CI verde na `main`:

```bash
cd /opt/espetinho && sudo bash deploy/atualizar.sh
```

Tem que aparecer `==> Backup do banco: ...` e, no fim, `==> Atualizado e no ar`.

## 3. Conferir

1. `curl -s https://espetinhodorico.com/health` mostra `"versao":"1.7.0"`.
2. Recarregue o app em cada aparelho. O menu lateral fica vinho.
3. Mesa de teste: lance 1 item pelo garçom, veja na cozinha, abra a conta e
   cancele a comanda.

## 4. Avisar a equipe

- Mesa livre é branca, ocupada é vermelha, aguardando pagamento é amarela.
- No garçom, voltar é a seta do topo.
- Na conta, juntar mesas fica dentro de "Transferir mesa".
- Quem usa o **APK** segue com o visual antigo até instalar um novo
  (`frontend/CONSTRUIR-APK.md`).

## 5. Voltar atrás

Só o código volta; o banco fica como está.

```bash
# no PC
git checkout main && git pull && git revert --no-edit <commit-da-1.7.0> && git push origin main

# na VPS
cd /opt/espetinho && sudo bash deploy/atualizar.sh
```
