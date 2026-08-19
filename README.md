# 🤖 Instagram Auto Commenter Bot

Automação simples, robusta e direta para envio de comentários em publicações do Instagram utilizando Puppeteer com navegador visível e login direto no site oficial.

---

## 🚀 Como Usar

Execute no terminal:
```bash
npm start
```

### O que vai acontecer:
1. Uma janela do Google Chrome abrirá na sua tela acessando o Instagram.
2. **Se você ainda não estiver logado**: Faça o login na própria janela do Instagram (com sua conta normalmente). O robô ficará aguardando você terminar.
3. **Assim que detectar o login**: O robô navegará automaticamente para a publicação alvo e começará a postar os comentários da lista de 5 em 5 segundos.
4. **Sessão Salva**: O login fica salvo na pasta `user_data`, então nas próximas vezes você já entrará direto!

---

## 📝 Personalizar Comentários
Edite o arquivo **`comments.txt`** e coloque seus comentários (um por linha).

---

## ⚙️ Configurações (.env / config.js)

- `POST_URL`: URL da publicação alvo.
- `INTERVAL_MS`: Intervalo entre comentários em milissegundos (padrão: `5000` = 5 segundos).
- `COMMENT_MODE`: `'sequential'` (na ordem) ou `'random'` (aleatório).
- `userDataDir`: Pasta onde a sessão do Instagram (cookies/login) fica gravada.
