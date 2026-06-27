CHANTIER MANAGER PRO

Sistema web simples para organizar chantiers, clientes, calendário, pagamentos, gastos, tarefas e relatórios.

ARQUIVOS:
- index.html: página principal
- styles.css: aparência do sistema
- app.js: funcionamento, cálculos e base de dados no navegador
- manifest.webmanifest: configuração para instalar como app
- service-worker.js: cache/offline quando publicado em HTTPS
- icon-192.png / icon-512.png: ícones do app

COMO USAR NO IPAD:
1. Publique a pasta em um serviço HTTPS, por exemplo GitHub Pages, Netlify, Vercel ou no servidor do seu site.
2. Abra o link no Safari do iPad.
3. Toque no botão Compartilhar.
4. Escolha “Adicionar à Tela de Início”.
5. O app vai abrir como um aplicativo.

IMPORTANTE:
- Esta versão guarda os dados no próprio aparelho usando localStorage.
- Use o botão Exportar JSON para fazer backup.
- Para usar em vários aparelhos ao mesmo tempo, precisa adicionar backend/banco de dados online, como Firebase, Supabase ou servidor próprio.

FUNCIONALIDADES:
- Cadastro de clientes
- Cadastro de chantiers
- Calendário mensal
- Pagamentos recebidos
- Gastos por chantier
- Cálculo automático de pendente, gasto e lucro previsto
- Tarefas por status
- Relatório financeiro
- Exportação JSON e CSV
- Importação de backup JSON
- Visual responsivo para iPad, telemóvel e computador
