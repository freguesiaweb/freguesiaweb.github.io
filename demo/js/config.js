/**
 * CONFIGURAÇÃO DO SITE
 * ------------------------------------------------------------------
 * API_URL: cole aqui a URL do App da Web do Apps Script (termina em /exec).
 * Enquanto estiver vazia, o site roda em MODO DEMONSTRAÇÃO (dados de exemplo,
 * nada é gravado de verdade). É assim que o protótipo é apresentado.
 *
 * O resto (serviços, horários, profissionais...) vem da planilha.
 * Os valores abaixo só aparecem no modo demonstração ou se a planilha estiver fora do ar.
 */
window.SALAO = {
  API_URL: 'demo-local', // não é vazio: o site usa o servidor do modelo, que roda no navegador (js/code-gs.js)

  fallback: {
    cfg: {
      nome: 'Studio Freguesia',
      whatsapp: '61995078697',
      endereco: 'Endereço fictício · Sua cidade',
      instagram: 'freguesiaweb',
      linkAvaliacao: '',
      linkMapa: 'https://www.google.com/maps/search/?api=1&query=Brasil',
      antecedenciaHoras: 2,
      diasAFrente: 60,
      passoMin: 30,
      prazoAlteracaoHoras: 5,
    },
    // MODELO DE SAÚDE: sem preço (preco: null). Exemplo de clínica com 3 profissionais; com 1 só, o passo "Com quem?" some sozinho.
    servicos: [
      { id: 'consulta', categoria: 'Consultas', nome: 'Primeira consulta', descricao: 'Conversa, exame e plano de cuidado', duracao: 40, preco: null, aPartirDe: false },
      { id: 'retorno', categoria: 'Consultas', nome: 'Retorno', descricao: 'Acompanhamento de quem já é paciente', duracao: 20, preco: null, aPartirDe: false },
      { id: 'servico-1', categoria: 'Procedimentos', nome: 'Corte feminino', descricao: '', duracao: 60, preco: null, aPartirDe: false },
    ],
    profissionais: [
      { id: 'principal', nome: 'Studio Freguesia', categorias: ['Consultas', 'Procedimentos'], foto: '' },
      { id: 'prof-2', nome: 'Carla Nunes', categorias: ['Consultas'], foto: '' },
      { id: 'prof-3', nome: 'Rafael Lima', categorias: ['Procedimentos'], foto: '' },
    ],
    escalasDemo: {},
    horarios: {
      0: null,
      1: { abre: '08:00', fecha: '19:00', pausaIni: '12:00', pausaFim: '13:30' },
      2: { abre: '08:00', fecha: '19:00', pausaIni: '12:00', pausaFim: '13:30' },
      3: { abre: '08:00', fecha: '19:00', pausaIni: '12:00', pausaFim: '13:30' },
      4: { abre: '08:00', fecha: '19:00', pausaIni: '12:00', pausaFim: '13:30' },
      5: { abre: '08:00', fecha: '17:30', pausaIni: '12:00', pausaFim: '13:30' },
      6: null,
    },
  },
};
