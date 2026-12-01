# MCZ RH Control

Sistema de gestão de RH, escalas mensais, adicional noturno, controle de atrasos, horas extras, compensações, férias/afastamentos, cursos e credenciais da **Catering MCZ**.

## Arquitetura

- **Front-end**: `index.html` (HTML/CSS/JS responsivo integrado via API REST)
- **Back-end**: Node.js + Express (`server/index.js`, `server/routes.js`, `server/auth.js`, `api/index.js`)
- **Banco de dados**: `@libsql/client` (funciona tanto com **Turso** na nuvem quanto com arquivo SQLite local `data/mcz-rh.db`)

---

## Como publicar grátis na Vercel + Turso (acesso externo com HTTPS)

### 1. Criar o banco de dados gratuito no Turso
1. Acesse [turso.tech](https://turso.tech) e crie uma conta gratuita.
2. No painel do Turso (ou pela CLI `turso`), crie um banco (ex.: `mcz-rh-control`).
3. Copie os dois dados de conexão do banco:
   - **`TURSO_DATABASE_URL`** (ex.: `libsql://mcz-rh-control-seuusuario.turso.io`)
   - **`TURSO_AUTH_TOKEN`** (token gerado com permissão de leitura e escrita)

### 2. Subir o projeto para o GitHub
1. Crie um repositório **privado** no GitHub e envie os arquivos do projeto (o `.gitignore` já evita subir `node_modules/` e arquivos locais de `data/`).

### 3. Fazer deploy na Vercel
1. Acesse [vercel.com](https://vercel.com), entre com sua conta do GitHub e clique em **Add New → Project**.
2. Selecione o repositório do **MCZ RH Control**.
3. Antes de clicar em Deploy, abra **Environment Variables** e adicione:
   - `TURSO_DATABASE_URL` = sua URL do Turso
   - `TURSO_AUTH_TOKEN` = seu token do Turso
4. Clique em **Deploy**. Em segundos o sistema estará no ar com **HTTPS automático**!

> **Migração de dados locais existentes:** se você já cadastrou dados no seu computador, acesse **Configurações → Exportar JSON** no sistema local antes de desligá-lo; depois entre na versão da Vercel, vá em **Configurações → Importar JSON** e envie o arquivo baixado.

---

## Como executar localmente (opcional)

Sem configurar variáveis do Turso, o sistema usa automaticamente o arquivo local `data/mcz-rh.db`:

```bash
npm install
npm start
```

Acesse `http://localhost:3000` (ou `http://<IP-DA-MAQUINA>:3000` na rede local).

---

## Credenciais iniciais

- **Administrador**: usuário `Cateringmcz` / senha `Fhricciardimcz` (altere logo no primeiro acesso em **Configurações**)
- **Operacional (Motoristas)**: usuário `Operacionalmcz` / senha `opmcz2027`
