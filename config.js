import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const config = {
  // URL da postagem do Instagram
  postUrl: process.env.POST_URL || 'https://www.instagram.com/p/Dblo9I-j4NN/',

  // Intervalo entre cada comentário (em milissegundos) - Padrão: 5 segundos (5000ms)
  intervalMs: Number(process.env.INTERVAL_MS) || 5000,

  // Variação aleatória extra no delay (em ms) para humanizar e reduzir risco de bloqueio (ex: 0 a 1000ms)
  randomDelayExtraMs: Number(process.env.RANDOM_DELAY_EXTRA_MS) || 0,

  // Modo de seleção de comentários: 'sequential' (na ordem) ou 'random' (aleatório)
  commentMode: process.env.COMMENT_MODE || 'sequential',

  // Caminho do arquivo de comentários
  commentsFile: path.resolve(__dirname, 'comments.txt'),

  // Diretório para salvar os dados da sessão (cookies, login, etc)
  userDataDir: path.resolve(__dirname, 'user_data'),

  // Executar com navegador visível (true = você vê a tela abrindo e pode fazer login)
  headless: false,
};
