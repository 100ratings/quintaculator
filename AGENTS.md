# Quintaculator: regras permanentes do projeto

## Design congelado (aprovado pelo usuário)

A interface de referência é a versão do commit `dba00d81a835dc5fe4aacda880f0b38de95ebe98`, baseada no projeto SumDuo. O usuário determinou que o design não deve mais ser alterado. A autorização para implementar novas funcionalidades não inclui autorização para redesenhar ou reajustar a interface.

- Preserve exatamente a geometria e o estilo: cores, gradientes, contornos, forma, dimensões, ordem e espaçamento das teclas, ícones, margens, posições do visor, fontes, tamanhos, alinhamentos, áreas seguras e layouts em portrait e landscape.
- Preserve o comportamento e a formatação dos números: ponto como separador de milhares, vírgula decimal, limite de nove algarismos, sinais, expressão, redução automática da fonte e recorte do visor.
- Preserve a resposta ao toque: números e igual registrados no contato do dedo, demais teclas no soltar, destaque visual de no mínimo 150 ms e fade de 100 ms com as mesmas cores e transições. Preserve também os gestos e a resposta a toques rápidos.
- Não altere o HTML visual, CSS, SVGs, ícone ou as rotinas de apresentação, formatação e feedback do JavaScript para implementar novos comportamentos. Trabalhe somente na lógica necessária à solicitação específica.
- Novas funções devem manter o comportamento de uma calculadora normal quando não estiverem sendo usadas.
- Compare as mudanças com a versão de referência; teste os comportamentos afetados e não faça ajustes estéticos ou de responsividade por iniciativa própria.
- Só modifique algum aspecto congelado se o usuário solicitar especificamente essa mudança visual ou de interação.

Este arquivo registra a preferência expressa do usuário para futuras alterações.

## Exceções expressamente solicitadas nesta evolução

- As únicas adições visuais autorizadas são o pontinho discreto da Quinta sobre as teclas existentes, os novos diálogos de configurações e instruções, e a tela simulada de relógio
- O modo Discreto e a força numérica podem modificar o conteúdo exibido somente quando usados; o modo Normal conserva o motor e a apresentação existentes
- Não adicionar temas alternativos nem botões de restauração de configurações. A seção Atualizações nas Configurações foi autorizada posteriormente; não adicionar controles de atualização à interface principal.
- Manter toda a interface e instruções em português do Brasil

## Atualizações (método Quinta)

- Consultar `version.json` sem cache uma única vez na execução inicial real. Não checar periodicamente nem no retorno do segundo plano.
- Verificar é somente uma consulta manual; Atualizar aplicativo é a ação de recarregar com versão e timestamp. A execução inicial pode recarregar automaticamente uma vez se detectar versão nova.
- Em cada publicação que alterar arquivos do aplicativo, incrementar a versão semântica em conjunto no JSON, updates.js, sw.js, HTML e manifesto. Use `node scripts/release.mjs X.Y.Z` para manter as referências coerentes; teste com `node --test tests/*.test.js`.
- Nunca apagar localStorage, IndexedDB ou preferências. O service worker gerencia apenas o cache próprio de arquivos estáticos, sem armazenar version.json. Preservar shell offline coerente.
