// Transforma parágrafos que só têm uma imagem em <figure> com legenda (o texto alternativo).
// Imagens com título "icone" (ícones de skill) ficam pequenas, na linha do texto.
export default function rehypeFiguras() {
  return (arvore) => {
    const visitar = (no) => {
      if (!no.children) return;
      no.children = no.children.map((filho) => {
        if (filho.type === 'element' && filho.tagName === 'img' && filho.properties?.title === 'icone') {
          filho.properties = { ...filho.properties, className: ['icone-skill'], title: undefined, width: 32, height: 32, loading: 'lazy' };
          return filho;
        }
        if (filho.type === 'element' && filho.tagName === 'p') {
          const reais = filho.children.filter((c) => !(c.type === 'text' && !c.value.trim()));
          if (reais.length === 1 && reais[0].type === 'element' && reais[0].tagName === 'img' && reais[0].properties?.title !== 'icone') {
            const img = reais[0];
            img.properties = { ...img.properties, loading: 'lazy', decoding: 'async' };
            const alt = String(img.properties.alt || '').trim();
            return {
              type: 'element', tagName: 'figure', properties: { className: ['figura'] },
              children: [img, ...(alt ? [{ type: 'element', tagName: 'figcaption', properties: {}, children: [{ type: 'text', value: alt }] }] : [])],
            };
          }
        }
        visitar(filho);
        return filho;
      });
    };
    visitar(arvore);
  };
}
