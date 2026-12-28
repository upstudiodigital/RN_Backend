# RN Backend

API NestJS, PostgreSQL e Prisma da plataforma administrativa RN.

## Executar
1. Instalar dependências com `npm ci` usando Node >= 22.22.
2. Configurar `.env` a partir de `.env.example`, sem versionar credenciais.
3. Executar `npm run prisma:generate` e aplicar migrações com `npm run db:deploy` no banco do ambiente.
4. `npm run build` e `npm start` para execução compilada; `npm run dev` para desenvolvimento.

## Documentos financeiros
- API privada `/api/v1/financial`: contratos, licitações, notas fiscais e anexos (PDF, PNG, JPG ou XML; até 10 MB por arquivo).
- Contratos gerados usam a revisão atual aprovada e são idempotentes por orçamento/revisão. O texto inicial permanece em `content`; `documentText` contém a versão editável.
- Os anexos são armazenados em PostgreSQL e baixados somente com sessão e permissão; não são arquivos públicos. A indicação de assinatura é declarada pelo usuário, sem validação criptográfica.
- Notas fiscais são cadastros e documentos, sem emissão, autorização ou cancelamento fiscal em SEFAZ/prefeituras.
- Dados empresariais fornecidos pela RN: RN Concretagem LTDA, CNPJ 26.736.855/0001-79, Rua Nestor Patricio, 87, Boa Esperanca, Sombrio/SC, CEP 88960-000. `RN_COMPANY_DOCUMENT` e `RN_COMPANY_ADDRESS` podem sobrescrever documento/endereço do template.
- Gerar minuta não registra assinatura, pedido, estoque ou recebimento. Revisar e completar os campos pendentes antes da assinatura.

## Verificações
`npm test` executa testes unitários. Integrações em `integration/` exigem um banco local isolado e recusam URLs remotas; use a configuração privada local documentada no frontend.
