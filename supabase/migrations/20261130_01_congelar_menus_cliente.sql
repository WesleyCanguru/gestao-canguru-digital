-- Menus do cliente por serviço (lib/clientMenu.ts).
-- Os padrões mudaram: Roteiros, Marca, Senhas, NPS, Relatórios, Criativos e Briefings deixam de
-- aparecer para todo cliente. Para os clientes que já existiam fora da Joey (agência 7) e do demo
-- antigo (agência 6) não perderem nada, grava em features_settings o que cada um via até hoje.
-- O que a equipe já tinha marcado à mão continua valendo (fica por cima).
-- Já rodada no banco em 30/11/2026, antes do merge (não muda nada com o código antigo).
update public.clients c
set features_settings = jsonb_build_object(
      'relatorios', true,
      'mapa', coalesce(c.services, '{}') @> array['Social Media'],
      'organico', coalesce(c.services, '{}') @> array['Social Media'],
      'briefings', coalesce(c.services, '{}') && array['Social Media', 'Tráfego Pago'],
      'criativos', coalesce(c.services, '{}') @> array['Tráfego Pago'],
      'ai_photos', coalesce(c.services, '{}') @> array['Fotos com IA'],
      'roteiros', true,
      'marca', true,
      'password_vault', true,
      'tutorials', true,
      'nps', true,
      'drive', true
    ) || coalesce(c.features_settings, '{}'::jsonb)
where c.agency_id not in (6, 7);
