import React from 'react';
import { useAuth } from '../../lib/supabase';
import { PageVisitsPanel, pagesForAgency } from './PageVisitsPanel';

/** Comercial > Páginas de apresentação: páginas sem preço mandadas 1:1 no WhatsApp, uma por nicho (hoje só advocacia). */
export const PaginasTab: React.FC = () => {
  const { agencyId } = useAuth();
  const pages = pagesForAgency(agencyId);
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 tracking-tight">Páginas de apresentação</h2>
          <p className="text-sm text-gray-500 mt-1">
            Links de apresentação por nicho (sem valores) para enviar no primeiro contato. A pessoa informa o nome ao abrir uma única vez no aparelho, e você acompanha leituras, tempo na página e cliques no WhatsApp ou no site. Abrir por "Ver" não entra na contagem.
          </p>
        </div>
      </div>
      {pages.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200/80 p-10 text-center text-sm text-gray-500">
          Nenhuma página de apresentação configurada para esta agência.
        </div>
      ) : (
        <div className="space-y-6">
          {pages.map(([slug]) => <PageVisitsPanel key={slug} slug={slug} />)}
        </div>
      )}
    </div>
  );
};
