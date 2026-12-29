# Publicar a 1.8.0

A migration só cria uma tabela nova (`inscricoes_aviso`); nenhum dado muda.

1. Com os testes do GitHub verdes, na VPS:

   ```bash
   cd /opt/espetinho && sudo bash deploy/atualizar.sh
   ```

2. Só nesta versão, ligue o backup diário à mão (o `atualizar.sh` que está
   rodando ainda é o antigo; das próximas vezes ele cuida disso):

   ```bash
   sudo cp deploy/backup-diario.service deploy/backup-diario.timer /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now backup-diario.timer
   sudo systemctl start backup-diario && systemctl status backup-diario --no-pager
   systemctl list-timers backup-diario.timer --no-pager
   ```

3. No celular do gerente: Mais, Avisos, Ligar avisos, Mandar um teste. No
   iPhone, abrir pelo ícone da tela de início.

4. Cupom novo: em Impressão, mande um **teste** antes de abrir a loja e confira
   as tarjas pretas, os três tamanhos de letra e os valores alinhados à direita.
   Opcional: copie `agente-impressao/logo.png` para a pasta do agente no PC do
   caixa (guarde a antiga); vale já no cupom seguinte.

## Voltar para a 1.7.1

A tabela nova não atrapalha a versão anterior: basta voltar o código
(`git checkout 7093587`), `npm ci`, `npm run build -w frontend` e
`systemctl restart pdv`. Não precisa restaurar o banco.

As cópias ficam no mesmo servidor: protegem de erro no banco, não da perda da
VPS. Para isso, veja o Litestream no `deploy/README.md`.
