# HERO 360 · Maren

Visita virtual de nove ambientes do Maren, em Piratininga.

## Abrir sem internet

Baixe o ZIP do repositório, extraia toda a pasta e abra `index.html` no navegador. Não precisa instalar servidor ou dependências. O navegador precisa ter WebGL habilitado.

Arraste a imagem para olhar ao redor. Use as setas no panorama ou os botões de ambientes para caminhar. Os botões de zoom, restauração da vista inicial e tela cheia ficam na própria visita.

## Imagens e navegação

As imagens do passeio são ilustrativas e creditadas à Ramabe Construtora. Cada arquivo da pasta `panoramas` mantém o JPG estereoscópico integral de 8.000 × 8.000. O botão **Salvar foto** gera um JPG da vista atual, com o ângulo e o zoom escolhidos. Em dispositivos com compartilhamento de arquivos, o botão abre o menu do sistema. No iPhone, escolha **Salvar Imagem** para guardar a foto em Fotos. Nos demais navegadores, o JPG é baixado. A visualização em tela usa uma das duas vistas do JPG. As posições e destinos das setas estão em `scenes.js`.

O script `python3 scripts/importar-panoramas.py` permite reconstruir os arquivos locais a partir das imagens públicas verificadas. Para usar o tour offline, a pasta `panoramas` precisa acompanhar o restante do projeto.
