import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import dotenv from 'dotenv';
import { config } from './config.js';

dotenv.config();
puppeteer.use(StealthPlugin());

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const cookieFilePath = path.join(config.userDataDir, 'cookies.json');

// Garante que a pasta user_data exista no Windows/Mac
if (!fs.existsSync(config.userDataDir)) {
  fs.mkdirSync(config.userDataDir, { recursive: true });
}

// Localiza o Chrome real instalado no sistema (evita bloqueios de bot do Instagram)
function getChromeExecutablePath() {
  const platform = process.platform;
  if (platform === 'win32') {
    const paths = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ];
    for (const p of paths) {
      if (fs.existsSync(p)) return p;
    }
  } else if (platform === 'darwin') {
    const paths = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ];
    for (const p of paths) {
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

// Salva os cookies da sessão no disco
async function saveCookies(page) {
  try {
    const cookies = await page.cookies();
    if (Array.isArray(cookies) && cookies.length > 0) {
      fs.writeFileSync(cookieFilePath, JSON.stringify(cookies, null, 2), 'utf-8');
    }
  } catch {}
}

// Restaura os cookies salvos
async function restoreCookies(page) {
  try {
    if (fs.existsSync(cookieFilePath)) {
      const data = fs.readFileSync(cookieFilePath, 'utf-8');
      const cookies = JSON.parse(data);
      if (Array.isArray(cookies) && cookies.length > 0) {
        await page.setCookie(...cookies);
      }
    }
  } catch {}
}

// Carrega os comentários do comments.txt
function loadComments() {
  try {
    if (fs.existsSync(config.commentsFile)) {
      const content = fs.readFileSync(config.commentsFile, 'utf-8');
      const lines = content
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (lines.length > 0) {
        return lines;
      }
    }
  } catch (err) {
    console.error('Erro ao ler comments.txt:', err.message);
  }
  return [
    'Top demais! 🔥',
    'Sensacional! 🚀',
    'Muito bom! 👏',
    'Excelente conteúdo! 💯',
    'Amei esse post! ❤️',
    'Incrível! ✨',
  ];
}

// Fecha pop-ups comuns do Instagram
async function dismissPopups(page) {
  try {
    const dismissSelectors = [
      'button:is(:has-text("Agora não"), :has-text("Not Now"), :has-text("Recusar"), :has-text("Cancelar"), :has-text("Salvar informações"), :has-text("Save Info"), :has-text("Permitir todos os cookies"), :has-text("Aceitar"), :has-text("Allow all cookies"))',
      'div[role="dialog"] button:is(:has-text("Agora não"), :has-text("Not Now"), :has-text("Cancelar"))',
    ];

    for (const sel of dismissSelectors) {
      const buttons = await page.$$(sel).catch(() => []);
      for (const btn of buttons) {
        try {
          await btn.click();
          await sleep(350);
        } catch {}
      }
    }
  } catch {}
}

// Verifica se o usuário está REALMENTE logado no feed (não em captcha/desafio)
async function isLoggedIn(page) {
  try {
    const url = page.url();

    // Se estiver em tela de checkpoint / captcha / 2FA / login, NÃO está logado
    if (
      url.includes('/challenge') ||
      url.includes('/checkpoint') ||
      url.includes('/two_factor') ||
      url.includes('/accounts/login') ||
      url.includes('/accounts/emailsignup')
    ) {
      return false;
    }

    // Checa texto de desafio na página
    const hasChallengeText = await page.evaluate(() => {
      const text = document.body.innerText || '';
      return (
        text.includes('Não sou um robô') ||
        text.includes("I'm not a robot") ||
        text.includes('Ajude-nos a confirmar') ||
        text.includes('Help us confirm') ||
        text.includes('Insira o código') ||
        text.includes('Enter the code') ||
        text.includes('Suspicious')
      );
    });
    if (hasChallengeText) return false;

    // Se tiver campo de usuário/senha visível, não está logado
    const loginInput = await page.$('input[name="username"], input[name="email"], input[type="password"]');
    if (loginInput) return false;

    // Checa cookie de sessão 'sessionid'
    const cookies = await page.cookies();
    const hasSessionCookie = cookies.some(
      (c) => (c.name === 'sessionid' || c.name === 'ds_user_id') && c.value && c.value.length > 4
    );

    // Procura elementos do menu de usuário conectado
    const navItem = await page.$(
      'svg[aria-label="Página inicial"], svg[aria-label="Home"], svg[aria-label="Mensagens"], svg[aria-label="Direct"], svg[aria-label="Pesquisa"], svg[aria-label="Search"], [aria-label="Perfil"], [aria-label="Profile"], a[href*="/direct/inbox/"], a[href*="/explore/"], img[alt*="foto do perfil" i], img[alt*="profile picture" i]'
    );

    if (hasSessionCookie && (navItem || !url.includes('/accounts/'))) {
      return true;
    }

    if (navItem) return true;

    return false;
  } catch {
    return false;
  }
}

// Procura e preenche o campo de comentário
async function postComment(page, commentText) {
  await dismissPopups(page);

  const commentSelectors = [
    'textarea[aria-label*="coment" i]',
    'textarea[aria-label*="comment" i]',
    'textarea[placeholder*="coment" i]',
    'textarea[placeholder*="comment" i]',
    'form textarea',
    'textarea',
    'div[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"]',
    '[role="textbox"]',
  ];

  let commentBox = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    for (const selector of commentSelectors) {
      try {
        const el = await page.$(selector);
        if (el && (await el.isIntersectingViewport())) {
          commentBox = el;
          break;
        }
      } catch {}
    }
    if (commentBox) break;

    try {
      const clickArea = await page.$(
        'section form, section textarea, [aria-label*="Coment" i], svg[aria-label="Comentar"], svg[aria-label="Comment"]'
      );
      if (clickArea) {
        await clickArea.click().catch(() => {});
        await sleep(400);
      }
    } catch {}

    await sleep(500);
  }

  if (!commentBox) {
    throw new Error('Campo de comentário não encontrado na página.');
  }

  // Foca e limpa
  await commentBox.click();
  await sleep(150);

  await page.evaluate((el) => {
    if (el.value !== undefined) el.value = '';
    else if (el.innerText !== undefined) el.innerText = '';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, commentBox);
  await sleep(100);

  // Digita o comentário
  await commentBox.type(commentText, { delay: 30 });
  await sleep(300);

  // Procura botão de publicar
  let submitted = false;
  const submitButtonSelectors = [
    'form button[type="submit"]',
    'button[type="submit"]',
    'form div[role="button"]:is(:has-text("Publicar"), :has-text("Post"))',
    'form button:is(:has-text("Publicar"), :has-text("Post"))',
    'div[role="button"]:is(:has-text("Publicar"), :has-text("Post"))',
    'button:is(:has-text("Publicar"), :has-text("Post"))',
  ];

  for (const selector of submitButtonSelectors) {
    try {
      const btn = await page.$(selector);
      if (btn) {
        const isDisabled = await page.evaluate(
          (el) => el.disabled || el.getAttribute('aria-disabled') === 'true',
          btn
        );
        if (!isDisabled) {
          await btn.click();
          submitted = true;
          break;
        }
      }
    } catch {}
  }

  // Se não achou botão ativo, tenta submeter via teclado (Enter)
  if (!submitted) {
    await page.keyboard.press('Enter');
  }

  await sleep(1200);

  // Checa se apareceu aviso de bloqueio temporário (Action Block)
  const actionBlocked = await page.evaluate(() => {
    const text = document.body.innerText || '';
    return (
      text.includes('Tente novamente mais tarde') ||
      text.includes('Try Again Later') ||
      text.includes('Bloqueamos determinadas atividades') ||
      text.includes('Action Blocked') ||
      text.includes('Não foi possível publicar')
    );
  });

  if (actionBlocked) {
    throw new Error('⚠️ ALERTA: O Instagram ativou um bloqueio temporário (Action Block) por excesso de ações.');
  }
}

async function run() {
  console.log('====================================================');
  console.log('🤖 Instagram Auto Commenter Bot');
  console.log('====================================================');
  console.log(`📌 Post alvo: ${config.postUrl}`);
  console.log(`⏱️ Intervalo: ${config.intervalMs / 1000} segundos`);
  console.log(`📂 Sessão salva em: ${config.userDataDir}`);
  console.log('====================================================\n');

  const comments = loadComments();
  console.log(`📝 Total de comentários carregados: ${comments.length}`);

  // Limpa possíveis locks residuais do Chrome (comum no Windows)
  const lockFiles = ['SingletonLock', 'SingletonSocket', 'SingletonCookie', 'lockfile'];
  for (const lock of lockFiles) {
    const lockPath = path.join(config.userDataDir, lock);
    if (fs.existsSync(lockPath)) {
      try { fs.unlinkSync(lockPath); } catch {}
    }
  }

  // Detecta se existe Google Chrome instalado na máquina para máxima discrição
  const chromeExecutable = getChromeExecutablePath();
  if (chromeExecutable) {
    console.log(`🌐 Navegador real detectado: ${chromeExecutable}`);
  }

  const chromeArgs = [
    '--disable-notifications',
    '--disable-infobars',
    '--disable-blink-features=AutomationControlled',
    '--window-size=1280,850',
  ];

  // Flags do Linux que causam aviso de "linha de comando não suportada" no Windows
  if (process.platform === 'linux') {
    chromeArgs.push('--no-sandbox', '--disable-setuid-sandbox');
  }

  const launchOptions = {
    headless: config.headless,
    userDataDir: config.userDataDir,
    defaultViewport: null,
    ignoreDefaultArgs: ['--enable-automation'],
    args: chromeArgs,
  };

  if (chromeExecutable) {
    launchOptions.executablePath = chromeExecutable;
  }

  // Inicia o navegador
  const browser = await puppeteer.launch(launchOptions);
  const page = (await browser.pages())[0] || (await browser.newPage());

  // Define User-Agent padrão do Windows para evitar detecção de robô no Instagram
  await page.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  );

  // Remove flags e propriedades de automação para evitar "Não sou um robô"
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'languages', { get: () => ['pt-BR', 'pt', 'en-US', 'en'] });
  });

  const cleanup = async () => {
    console.log('\n🛑 Encerrando o bot com segurança e salvando sessão...');
    try {
      await saveCookies(page);
      await browser.close();
    } catch {}
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  try {
    // Restaura cookies caso existam
    await restoreCookies(page);

    console.log('🌐 Acessando o Instagram...');
    await page.goto('https://www.instagram.com/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(2500);

    // Verifica se está logado
    let loggedIn = await isLoggedIn(page);
    if (!loggedIn) {
      console.log('\n⚠️ VOCÊ NÃO ESTÁ LOGADO NO INSTAGRAM!');
      console.log('👉 Por favor, faça login ou resolva o CAPTCHA diretamente na janela do navegador.');
      console.log('⏳ O robô está aguardando você concluir a autenticação...\n');

      let notifiedChallenge = false;

      while (!loggedIn) {
        await sleep(3000);
        // NOTA: Não executamos dismissPopups aqui para não atrapalhar a digitação ou o clique no CAPTCHA

        const currentUrl = page.url();
        const hasChallenge = currentUrl.includes('/challenge') || currentUrl.includes('/checkpoint');

        if (hasChallenge && !notifiedChallenge) {
          console.log('🛡️ Verificação de segurança detectada ("Não sou um robô" / Checkpoint).');
          console.log('👉 Resolva a verificação na janela do navegador para continuar...');
          notifiedChallenge = true;
        }

        loggedIn = await isLoggedIn(page);
        if (loggedIn) {
          console.log('\n✅ Login e autenticação detectados com sucesso!');
          console.log('💾 Sessão salva com sucesso no disco!');
          await sleep(2000);
          await dismissPopups(page);
          await saveCookies(page);
          break;
        }
      }
    } else {
      console.log('✅ Sessão ativa encontrada! Usuário já está logado.\n');
      await saveCookies(page);
    }

    // Navega até o post alvo
    console.log(`🔗 Navegando até o post: ${config.postUrl}`);
    await page.goto(config.postUrl, { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(3000);
    await dismissPopups(page);

    let commentIndex = 0;
    let count = 1;

    console.log(`🚀 Iniciando envio de comentários a cada ${config.intervalMs / 1000} segundos...\n`);

    while (true) {
      let commentText = '';
      if (config.commentMode === 'random') {
        const randomIndex = Math.floor(Math.random() * comments.length);
        commentText = comments[randomIndex];
      } else {
        commentText = comments[commentIndex % comments.length];
        commentIndex++;
      }

      const timestamp = new Date().toLocaleTimeString('pt-BR');

      try {
        console.log(`[${timestamp}] [Envio #${count}] Comentando: "${commentText}"`);
        await postComment(page, commentText);
        console.log(`[${timestamp}] [Envio #${count}] ✅ Comentário postado com sucesso!`);
        count++;

        if (count % 5 === 0) {
          await saveCookies(page);
        }
      } catch (err) {
        console.error(`[${timestamp}] ❌ Erro ao enviar comentário: ${err.message}`);
        if (err.message.includes('Action Block')) {
          console.log('\n⏸️ Pausando bot para evitar bloqueio maior da conta. Pressione Ctrl+C para encerrar.');
          break;
        }
        console.log('🔄 Tentando recarregar a página do post...');
        await page.goto(config.postUrl, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
        await sleep(2000);
      }

      const waitTime = config.intervalMs + Math.floor(Math.random() * (config.randomDelayExtraMs || 0));
      console.log(`⏳ Aguardando ${(waitTime / 1000).toFixed(1)} segundos para o próximo...\n`);
      await sleep(waitTime);
    }
  } catch (error) {
    console.error('💥 Erro fatal no bot:', error);
  }
}

run();
