# Quintaculator

Calculadora em português, com design escuro e layouts em retrato e paisagem do projeto SumDuo. A interface principal, os glifos, o CSS, as dimensões, o formato numérico e os tempos de toque da versão aprovada são preservados.

## Calculadora

- Soma, subtração, multiplicação, divisão, porcentagem e inversão de sinal
- Prioridade de operações, repetição do igual e exclusão de um caractere
- Nove algarismos na entrada normal, separadores brasileiros e redução automática do texto
- Números e igual processados no contato; demais teclas no soltar; flash mínimo de 150 ms e fade de 100 ms
- Teclado físico, gesto no visor para apagar e pressão de 700 ms sobre apagar para limpar
- Histórico local, reutilização de resultados e PWA instalável com funcionamento offline

## Quinta

O indicador discreto é atualizado a cada resultado válido do igual e permanece ao limpar a conta ou configurar a quantidade. A nova quantidade só afeta o indicador no próximo igual. Configure de dois a cinco objetos e coloque o objeto escolhido na segunda posição a partir da esquerda.

| Indicador | Contagem |
| --- | --- |
| ± | Objetos a partir da esquerda |
| 0 | Movimentos a partir da esquerda |
| , | Movimentos a partir da direita |
| = | Objetos a partir da direita |

Conte voltando pelas extremidades sem repetir o último objeto. Use a parte inteira do valor absoluto. O resultado zero é um caso especial: selecione diretamente o segundo objeto.

## Atalhos

| Ação | Função |
| --- | --- |
| Segurar = por 4 segundos | Configurações |
| Segurar × por 3 segundos | Tamanho e cor do pontinho, com ajustes independentes para Números (±, 0 e ,) e Operações (=) |
| Digitar 2, 3, 4 ou 5 e tocar na calculadora no canto superior direito ou na tecla ± | Configurar quantidade de objetos e zerar o visor |
| Segurar a vírgula por 700 ms | Consultar quantidade de objetos enquanto segura |
| Segurar AC por 4 segundos | Ocultar o indicador |
| Deslizar dois dedos para baixo | Configurações |
| Deslizar dois dedos para cima | Histórico |
| Desenhar um círculo | Preparar força numérica para o próximo igual |
| Três toques rápidos na vírgula | Tela de relógio e avisos simulados |

Os gestos de navegação podem usar um dedo em vez de dois. Os menus contêm as instruções completas em português do Brasil.

Em Funções, configure um número, uma palavra (A=01 a Z=26), uma carta da ordem Mnemônica, uma data ou um horário, inclusive com antecipação de cinco ou dez segundos. A força numérica só altera um resultado após o gesto circular. Depois, as contas são genuínas novamente. O modo Discreto oculta a expressão completa. As preferências e o último indicador são locais ao dispositivo.

## Execução e testes

Abra `index.html` ou sirva os arquivos por HTTP. Para publicar com GitHub Pages, escolha a branch `main` e a pasta `/ (root)` em Settings > Pages.

Execute `node --test tests/quinta.test.js` para verificar a matemática da Quinta, os alvos e os gestos. O teste simula 4.000 contagens; a validação física dos gestos e da apresentação em dispositivos móveis deve ser feita no aparelho.

## Atualizações

O app verifica a versão publicada automaticamente somente em uma nova execução real. Se houver uma versão mais recente, recarrega uma vez com URL versionada; retornar de uma sessão suspensa não ativa a consulta. Em Configurações, a seção Atualizações exibe a versão instalada, o status, Verificar (consulta sem recarregar) e Atualizar aplicativo (quando disponível). Se não houver internet, a versão já instalada continua funcionando.

Para publicar alterações, execute `node scripts/release.mjs X.Y.Z` com uma versão superior à atual, rode `node --test tests/*.test.js` e publique os arquivos juntos no mesmo commit. O script sincroniza a versão do JSON, JavaScript, service worker, HTML e manifesto. O service worker mantém arquivos de uma versão coerente para uso offline; preferências e histórico permanecem no mesmo armazenamento.
