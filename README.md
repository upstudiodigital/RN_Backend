# RN Backend

API NestJS, PostgreSQL e Prisma da plataforma administrativa RN.

## Executar
1. Instalar dependências com `npm ci` usando Node 24.x.
2. Configurar `.env` a partir de `.env.example`, sem versionar credenciais.
3. Executar `npm run prisma:generate` e aplicar migrações com `npm run db:deploy` no banco do ambiente.
4. `npm run build` e `npm start` para execução compilada; `npm run dev` para desenvolvimento.

## Documentos financeiros
- API privada `/api/v1/financial`: contratos, licitações, notas fiscais e anexos (PDF, PNG, JPG ou XML; até 10 MB por arquivo).
- Contratos gerados usam a revisão atual aprovada e são idempotentes por orçamento/revisão. O texto inicial permanece em `content`; `documentText` contém a versão editável.
- Os anexos são armazenados em PostgreSQL e baixados somente com sessão e permissão; não são arquivos públicos. A indicação de assinatura é declarada pelo usuário, sem validação criptográfica.
- Notas fiscais são cadastros e documentos, sem emissão, autorização ou cancelamento fiscal em SEFAZ/prefeituras.
- Configure `RN_COMPANY_LEGAL_NAME`, `RN_COMPANY_TRADE_NAME`, `RN_COMPANY_DOCUMENT` e `RN_COMPANY_ADDRESS` no ambiente do back-end para gerar minutas e preencher o formulário a partir do orçamento. Razão social, CNPJ e endereço ausentes aparecem como pendências na minuta. O nome fantasia é opcional.
- Gerar minuta não registra assinatura, pedido, estoque ou recebimento. Revisar e completar os campos pendentes antes da assinatura.

## Verificações
`npm test` executa testes unitários. Integrações em `integration/` exigem um banco local isolado e recusam URLs remotas; use a configuração privada local documentada no frontend.


## Deploy na Vercel
- Configuração versionada em `vercel.json`, Framework Preset `nestjs`, entrada `src/main.ts` e Node 24.x.
- O build configurado gera o Prisma; a Vercel compila e empacota o backend nativamente. Não criar rewrites para `api/index` nem configurar `dist` como diretório de arquivos estáticos.
- Manter o Output Directory sem override no painel. A raiz do projeto deve ser a raiz deste repositório.
- Variáveis obrigatórias no ambiente: `DATABASE_URL` e `APP_ORIGINS` (origem HTTPS do frontend, sem barra final; múltiplas origens separadas por vírgula). Configurações SMTP/recuperação são necessárias para recuperação de senha.
- As migrações são uma etapa separada; gerar o Prisma no build não altera tabelas ou dados.
- Verificar `/api/v1/health/live` (processo) e `/api/v1/health/ready` (banco). A raiz `/` não é uma página da aplicação.
- PDFKit é carregado por `import()` nativo somente quando um PDF é gerado. Isso evita `ERR_REQUIRE_ESM` do Fontkit 3 em runtimes CommonJS. Os arquivos de logo e fontes são incluídos no pacote da função.
- `npm run test:serverless` valida a API compilada e os PDFs com `--no-experimental-require-module`, incluindo inicialização sem depender de acesso ao banco.
