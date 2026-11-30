/**
 * Mensagens do grupo de WhatsApp no onboarding (card do cliente › Resumo).
 * Cada mensagem se monta com o que já aconteceu: o que está feito não é pedido de novo.
 * "Feito" vem do Pouch (acesso conferido, estratégia enviada...) ou do checklist da equipe ticado à mão.
 */

export type MsgLang = 'pt' | 'en' | 'es';
export type MsgId = 'boas_vindas' | 'acessos' | 'estrategia' | 'lembrete_aprovacao' | 'no_ar';

export type Pending = 'google_ads' | 'meta' | 'ga4' | 'gtm';

export type MsgFacts = {
  lang: MsgLang;
  clientName: string;
  firstName: string;
  portalUrl: string;
  loginEmail: string;
  accessEmail: string;       // e-mail para convidar no Google Ads, GA4 e GTM
  metaAccessEmail: string;   // e-mail/ID usado no Meta
  pending: Pending[];        // o que falta o cliente liberar
  weCreate: Pending[];       // o que nós vamos criar (cliente não tem)
  strategyLink: string;      // vazio = ainda não tem estratégia pronta
  strategyApproved: boolean;
  liveAt: string | null;
};

const T = (lang: MsgLang, pt: string, en: string, es: string) => (lang === 'en' ? en : lang === 'es' ? es : pt);

const NAME: Record<Pending, string> = { google_ads: 'Google Ads', meta: 'Meta (Facebook/Instagram)', ga4: 'Google Analytics 4', gtm: 'Google Tag Manager' };

const howTo = (p: Pending, f: MsgFacts): string => {
  const l = f.lang;
  switch (p) {
    case 'ga4': return T(l,
      `• Google Analytics: Administrador (engrenagem, canto de baixo) › Gerenciamento de acesso à propriedade › + › Adicionar usuários › ${f.accessEmail} › função Editor › Adicionar.`,
      `• Google Analytics: Admin (gear icon, bottom left) › Property access management › + › Add users › ${f.accessEmail} › role Editor › Add.`,
      `• Google Analytics: Administrar (engranaje, abajo a la izquierda) › Gestión de acceso a la propiedad › + › Añadir usuarios › ${f.accessEmail} › rol Editor › Añadir.`);
    case 'gtm': return T(l,
      `• Tag Manager: Administrador › Gerenciamento de usuários › + › Adicionar usuários › ${f.accessEmail} › permissão do contêiner: Publicar › Convidar.`,
      `• Tag Manager: Admin › User Management › + › Add users › ${f.accessEmail} › container permission: Publish › Invite.`,
      `• Tag Manager: Administrar › Gestión de usuarios › + › Añadir usuarios › ${f.accessEmail} › permiso del contenedor: Publicar › Invitar.`);
    case 'google_ads': return T(l,
      `• Google Ads: Administrador › Acesso e segurança › + › ${f.accessEmail} › Acesso padrão › Enviar convite.`,
      `• Google Ads: Admin › Access and security › + › ${f.accessEmail} › Standard access › Send invitation.`,
      `• Google Ads: Administración › Acceso y seguridad › + › ${f.accessEmail} › Acceso estándar › Enviar invitación.`);
    case 'meta': return T(l,
      `• Meta: o passo a passo com prints está no seu painel (${f.portalUrl}), em "Acessos".`,
      `• Meta: the step-by-step with screenshots is in your dashboard (${f.portalUrl}), under "Access".`,
      `• Meta: el paso a paso con capturas está en tu panel (${f.portalUrl}), en "Accesos".`);
  }
};

const list = (items: string[], lang: MsgLang) => {
  if (items.length <= 1) return items.join('');
  const last = items[items.length - 1];
  return `${items.slice(0, -1).join(', ')} ${T(lang, 'e', 'and', 'y')} ${last}`;
};

const accessBlock = (f: MsgFacts) => {
  const l = f.lang;
  const lines = [
    T(l,
      `Para começar, falta liberar ${list(f.pending.map(p => NAME[p]), l)}. Leva uns 5 minutos:`,
      `To get started, we just need access to ${list(f.pending.map(p => NAME[p]), l)}. It takes about 5 minutes:`,
      `Para empezar, solo falta dar acceso a ${list(f.pending.map(p => NAME[p]), l)}. Toma unos 5 minutos:`),
    ...f.pending.map(p => howTo(p, f)),
    T(l,
      'Se não tiver alguma dessas contas ou travar em algum passo, me avisa aqui que a gente cria ou faz junto por vídeo.',
      "If you don't have one of these accounts or get stuck, just tell me here and we'll set it up or do it together on a quick call.",
      'Si no tienes alguna de estas cuentas o te trabas en algún paso, avísame aquí y la creamos o lo hacemos juntos por videollamada.'),
  ];
  return lines.join('\n');
};

export type GroupMessage = { id: MsgId; title: string; when: string; text: string };

export const buildMessages = (f: MsgFacts): GroupMessage[] => {
  const l = f.lang;
  const out: GroupMessage[] = [];
  // 1. Boas-vindas
  const welcome = [
    T(l, `Oi, ${f.firstName}! Bem-vindo à Joey. Este é o grupo da ${f.clientName}: aqui a gente combina tudo e te mantém atualizado.`,
      `Hi ${f.firstName}, welcome to Joey! This is the ${f.clientName} group: we'll handle everything here and keep you posted.`,
      `¡Hola, ${f.firstName}! Bienvenido a Joey. Este es el grupo de ${f.clientName}: aquí coordinamos todo y te mantenemos al día.`),
    T(l, `Seu painel: ${f.portalUrl} (entra com ${f.loginEmail || 'o e-mail do cadastro'} e a senha que você criou). Lá ficam a estratégia, os contatos que chegarem e os relatórios.`,
      `Your dashboard: ${f.portalUrl} (log in with ${f.loginEmail || 'your sign-up email'} and the password you created). Your strategy, new leads and reports live there.`,
      `Tu panel: ${f.portalUrl} (entra con ${f.loginEmail || 'el correo del registro'} y la contraseña que creaste). Ahí están la estrategia, los contactos que lleguen y los reportes.`),
  ];
  if (f.pending.length) welcome.push('', accessBlock(f));
  if (f.strategyLink && !f.strategyApproved) {
    welcome.push('', T(l, `A estratégia já está pronta: ${f.strategyLink}. No final da página tem o botão para aprovar ou pedir ajuste. Com o ok, a campanha sobe em até 48h.`,
      `Your strategy is ready: ${f.strategyLink}. At the bottom of the page you can approve it or ask for changes. Once approved, the campaign goes live within 48 hours.`,
      `La estrategia ya está lista: ${f.strategyLink}. Al final de la página puedes aprobarla o pedir ajustes. Con tu ok, la campaña sale en hasta 48 h.`));
  } else if (!f.strategyLink) {
    welcome.push('', T(l, 'Os próximos passos: 1) acessos, 2) a gente monta a estratégia e você aprova, 3) a campanha sobe em até 48h depois da aprovação.',
      "Next steps: 1) access, 2) we build your strategy and you approve it, 3) the campaign goes live within 48 hours of approval.",
      'Próximos pasos: 1) accesos, 2) armamos la estrategia y la apruebas, 3) la campaña sale en hasta 48 h después de la aprobación.'));
  } else if (f.strategyApproved && !f.liveAt) {
    welcome.push('', T(l, 'A estratégia está aprovada. Agora a gente sobe a campanha e te avisa aqui quando estiver no ar.',
      "Your strategy is approved. We're setting up the campaign now and will let you know here as soon as it's live.",
      'La estrategia está aprobada. Ahora subimos la campaña y te avisamos aquí cuando esté al aire.'));
  }
  out.push({ id: 'boas_vindas', title: 'Boas-vindas', when: 'Assim que o cliente entrar no grupo', text: welcome.join('\n') });

  // 2. Cobrança de acessos
  if (f.pending.length) {
    out.push({
      id: 'acessos', title: 'Cobrar acessos', when: 'Dias 1, 3 e 5 depois das boas-vindas. No dia 7, o sócio liga.',
      text: [T(l, `${f.firstName}, conseguiu liberar os acessos? Ainda falta ${list(f.pending.map(p => NAME[p]), l)}.`,
        `${f.firstName}, were you able to grant access? We're still missing ${list(f.pending.map(p => NAME[p]), l)}.`,
        `${f.firstName}, ¿pudiste dar los accesos? Todavía falta ${list(f.pending.map(p => NAME[p]), l)}.`),
        ...f.pending.map(p => howTo(p, f)),
        T(l, 'Se preferir, a gente faz junto em 10 minutos por vídeo. Qual horário fica bom?',
          'If you prefer, we can do it together in 10 minutes on a video call. What time works for you?',
          'Si prefieres, lo hacemos juntos en 10 minutos por videollamada. ¿Qué horario te queda bien?')].join('\n'),
    });
  }

  // 3. Estratégia pronta
  if (f.strategyLink && !f.strategyApproved) {
    out.push({
      id: 'estrategia', title: 'Estratégia pronta', when: 'Quando a estratégia estiver revisada',
      text: T(l, `${f.firstName}, a estratégia da ${f.clientName} está pronta: ${f.strategyLink}\nLeva uns 5 minutos para ler. Se estiver ok, é só clicar em Aprovar no final da página. Se quiser mudar algo, comenta lá ou aqui.`,
        `${f.firstName}, the ${f.clientName} strategy is ready: ${f.strategyLink}\nIt takes about 5 minutes to read. If it looks good, just click Approve at the bottom of the page. Want to change something? Comment there or here.`,
        `${f.firstName}, la estrategia de ${f.clientName} está lista: ${f.strategyLink}\nToma unos 5 minutos leerla. Si está bien, solo haz clic en Aprobar al final de la página. Si quieres cambiar algo, coméntalo ahí o aquí.`),
    });
    out.push({
      id: 'lembrete_aprovacao', title: 'Lembrete de aprovação', when: '2 dias sem aprovar',
      text: T(l, `${f.firstName}, a estratégia está esperando o seu ok: ${f.strategyLink}\nAssim que você aprovar, a campanha sobe em até 48h.`,
        `${f.firstName}, the strategy is waiting for your ok: ${f.strategyLink}\nAs soon as you approve it, the campaign goes live within 48 hours.`,
        `${f.firstName}, la estrategia está esperando tu ok: ${f.strategyLink}\nApenas la apruebes, la campaña sale en hasta 48 h.`),
    });
  }

  // 4. No ar
  out.push({
    id: 'no_ar', title: 'Campanha no ar', when: 'Só depois de conferir que os anúncios estão rodando',
    text: T(l, `A campanha da ${f.clientName} está no ar. Os contatos que chegarem aparecem no seu painel: ${f.portalUrl}\nNos primeiros dias o Google e a Meta ainda estão aprendendo, então os números oscilam. Toda segunda você recebe o resumo da semana.`,
      `The ${f.clientName} campaign is live! New leads will show up in your dashboard: ${f.portalUrl}\nFor the first few days Google and Meta are still learning, so numbers will move around. Every Monday you'll get a weekly summary.`,
      `¡La campaña de ${f.clientName} está al aire! Los contactos que lleguen aparecen en tu panel: ${f.portalUrl}\nEn los primeros días Google y Meta todavía están aprendiendo, así que los números varían. Cada lunes recibes el resumen de la semana.`),
  });

  return out;
};

/** Qual mensagem é a da vez. */
export const nextMessageId = (f: MsgFacts, welcomeSent: boolean): MsgId => {
  if (!welcomeSent) return 'boas_vindas';
  if (f.liveAt) return 'no_ar';
  if (f.pending.length) return 'acessos';
  if (f.strategyLink && !f.strategyApproved) return 'estrategia';
  return 'no_ar';
};
