# Ligação da gestão pedagógica à calculadora (entrada sem palavra-passe)

O botão na app de gestão pedagógica leva a pessoa que tem sessão nessa app para a calculadora,
já com sessão aberta. Não é pedida nenhuma palavra-passe.

## Como funciona

1. A pessoa carrega no botão na app de gestão.
2. **O servidor** da app de gestão cria um *bilhete* assinado com o segredo partilhado
   `LIGACAO_GESTAO_SECRET` e envia o navegador para:
   `https://<endereço da calculadora>/api/entrar-gestao?t=<bilhete>`
3. A calculadora verifica o bilhete:
   - a assinatura está certa;
   - o bilhete está dentro da validade (máximo de 5 minutos);
   - o bilhete ainda não foi usado;
   - o email é da direção ou de um professor com ficha.

   Depois abre a sessão dessa pessoa.

## Formato do bilhete

```
bilhete = base64url(JSON) + "." + base64url(HMAC-SHA256(segredo, base64url(JSON)))
```

O JSON tem estes campos:

| campo | obrigatório | significado |
|---|---|---|
| `email` | sim | email **de quem tem sessão na app de gestão** (o próprio professor, ou um membro da direção) |
| `exp` | sim | validade em segundos Unix: agora + 120 (no máximo 300) |
| `jti` | sim | identificador aleatório, com 16 a 100 caracteres, diferente em cada clique |
| `prof` | não | email do professor cuja ficha se quer abrir; só funciona quando `email` é da direção |

## Regras de segurança

- O bilhete é criado **só no servidor**. O segredo nunca vai para o navegador.
- `email` é sempre o da pessoa autenticada, nunca o do professor que se está a ver no ecrã.
  Para a direção abrir a ficha de um professor, usa-se o campo `prof`.
- O segredo é igual nas duas apps. Partilha-se por um canal privado, nunca por email ou chat.
- A chave `SUPABASE_SERVICE_ROLE_KEY` fica só na calculadora.

## Exemplo (Node.js, no servidor da app de gestão)

```js
const crypto = require('crypto');
const b64u = s => Buffer.from(s).toString('base64url');

function linkCalculadora(emailDaSessao, emailProfessorAbrir) {
  const corpo = b64u(JSON.stringify({
    email: emailDaSessao,
    prof: emailProfessorAbrir || undefined,
    exp: Math.floor(Date.now() / 1000) + 120,
    jti: crypto.randomUUID()
  }));
  const assin = crypto.createHmac('sha256', process.env.LIGACAO_GESTAO_SECRET).update(corpo).digest('base64url');
  return 'https://<endereço da calculadora>/api/entrar-gestao?t=' + corpo + '.' + assin;
}
// No botão: um endpoint do servidor responde com um redirecionamento para linkCalculadora(...)
```

## Erros

Se a entrada falhar, a calculadora mostra uma mensagem e o ecrã de entrada normal. A causa vem
no endereço, em `#gestao_erro=`:

| código | causa |
|---|---|
| `bilhete` | assinatura errada ou bilhete mal formado |
| `expirado` | fora da validade |
| `usado` | o bilhete já foi usado |
| `sem_acesso` | o email não é da direção nem de um professor com ficha |
| `config` | faltam variáveis na Vercel |
| `servidor` | erro ao falar com o Supabase |
