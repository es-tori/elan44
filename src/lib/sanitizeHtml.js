// Assainisseur d'HTML pour le contenu stocké (pages légales).
// N'autorise qu'un sous-ensemble de balises de mise en forme produites par
// l'éditeur riche et supprime tout ce qui peut exécuter du code :
// script/style/iframe/objets, attributs d'événement (on*), style inline et
// liens aux protocoles dangereux (javascript:, data:…).
const ALLOWED = new Set([
  'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'H1', 'H2', 'H3', 'H4',
  'UL', 'OL', 'LI', 'A', 'BLOCKQUOTE', 'SPAN', 'DIV', 'HR',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'CODE', 'PRE',
]);

// Balises supprimées avec leur contenu : jamais rendues, même en texte.
const DROP = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'BASE',
  'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'SVG', 'MATH', 'NOSCRIPT',
  'TEMPLATE', 'IMG', 'VIDEO', 'AUDIO', 'SOURCE', 'CANVAS', 'FRAME',
  'FRAMESET', 'APPLET',
]);

// Seuls ces protocoles (ou un chemin interne) sont acceptés pour un lien.
const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/|#)/i;
const SAFE_CLASS = /^[A-Za-z0-9 _-]{1,100}$/;

function copyChildren(source, target, doc) {
  source.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      target.appendChild(doc.createTextNode(child.nodeValue));
      return;
    }
    if (child.nodeType !== 1) return; // commentaires, instructions…
    const tag = child.tagName.toUpperCase();
    if (DROP.has(tag)) return;
    if (!ALLOWED.has(tag)) {
      // Balise inconnue : on conserve son contenu, jamais la balise.
      copyChildren(child, target, doc);
      return;
    }
    const el = doc.createElement(tag);
    if (tag === 'A') {
      const href = (child.getAttribute('href') || '').trim();
      if (SAFE_HREF.test(href)) {
        el.setAttribute('href', href);
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer nofollow');
      }
    }
    const cls = child.getAttribute('class');
    if (cls && SAFE_CLASS.test(cls)) el.setAttribute('class', cls);
    copyChildren(child, el, doc);
    target.appendChild(el);
  });
}

export function sanitizeHtml(html) {
  if (!html) return '';
  // Document inerte : rien n'y est exécuté ni chargé pendant l'analyse.
  const parsed = new DOMParser().parseFromString(String(html), 'text/html');
  const doc = document.implementation.createHTMLDocument('');
  const root = doc.createElement('div');
  copyChildren(parsed.body, root, doc);
  return root.innerHTML;
}