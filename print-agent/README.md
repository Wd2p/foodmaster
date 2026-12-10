# Agente de impressão — Food Master

Imprime automaticamente cada pedido no setor certo (cozinha, bar, caixa).

1. Instale o Node.js 18+ no computador do restaurante (o mesmo que fica ligado no expediente).
2. No painel, em **Impressoras**, cadastre cada impressora térmica com o IP fixo e o setor.
3. Clique em **Gerar chave do agente** e copie a chave (aparece uma vez).
4. Rode:

```
FM_URL=https://SEU-PROJETO.supabase.co FM_ANON_KEY=CHAVE_PUBLICA FM_AGENT_TOKEN=fsp_... node agente.mjs
```

Teste sem impressora: acrescente `FM_DRY_RUN=1` (mostra a comanda no terminal).
Acentos: se a impressora aceitar página de código Windows-1252, use `FM_CODEPAGE=wpc1252`; o padrão remove acentos para funcionar em qualquer modelo.
Para iniciar com o Windows, use o Agendador de Tarefas ou `pm2`.

Segurança: a chave do agente só consegue pegar e confirmar trabalhos de impressão do próprio restaurante. Pode ser revogada no painel a qualquer momento.
