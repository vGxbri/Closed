/**
 * Web pública de Closed
 * Genera en docs/ las páginas de soporte, términos y privacidad que sirve
 * GitHub Pages, a partir de los mismos textos que muestra la app
 * (constants/legal.ts). Ejecutar tras cambiar esos textos:
 *
 *   node scripts/build-legal-site.mjs
 *
 * Necesita Node 23.6 o superior para importar el archivo .ts directamente.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  LEGAL_DOCUMENTS,
  LEGAL_OWNER,
  LEGAL_UPDATED_AT,
  SUPPORT_EMAIL,
} from "../constants/legal.ts";

const DOCS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "docs");

const escapeHtml = (text) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Escapa un párrafo y convierte en enlaces el correo de soporte y la AEPD. */
const formatParagraph = (text) =>
  escapeHtml(text)
    .replaceAll(
      SUPPORT_EMAIL,
      `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`,
    )
    .replace(
      "aepd.es",
      '<a href="https://www.aepd.es" rel="noopener">aepd.es</a>',
    );

const PAGES = [
  { id: "soporte", path: "", label: "Soporte" },
  { id: "terminos", path: "terminos/", label: "Términos" },
  { id: "privacidad", path: "privacidad/", label: "Privacidad" },
];

/** Plantilla común. `root` es la ruta relativa a la raíz del sitio. */
function layout({ id, title, description, root, body }) {
  const nav = PAGES.map(
    (page) =>
      `<a href="${root}${page.path || "./"}"${
        page.id === id ? ' aria-current="page"' : ""
      }>${page.label}</a>`,
  ).join("\n        ");

  return `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="color-scheme" content="light dark" />
    <link rel="icon" type="image/png" href="${root}img/favicon.png" />
    <link rel="apple-touch-icon" href="${root}img/icon.png" />
    <link rel="stylesheet" href="${root}styles.css" />
  </head>
  <body>
    <a class="skip" href="#contenido">Saltar al contenido</a>
    <header class="top">
      <a class="brand" href="${root || "./"}">
        <picture>
          <source srcset="${root}img/logo-on-dark.png" media="(prefers-color-scheme: dark)" />
          <img src="${root}img/logo-on-light.png" alt="Closed" width="105" height="24" />
        </picture>
      </a>
      <nav aria-label="Secciones">
        ${nav}
      </nav>
    </header>
    <main id="contenido">
${body}
    </main>
    <footer class="foot">
      <p>Closed · ${escapeHtml(LEGAL_OWNER)}</p>
      <p><a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></p>
    </footer>
  </body>
</html>
`;
}

/** Título con el acento en cursiva serif, como StepTitle en la app. */
const pageTitle = (main, accent, subtitle) => `      <h1 class="title">
        <span class="main">${escapeHtml(main)}</span>
        <span class="accent">${escapeHtml(accent)}</span>
      </h1>
      <hr class="divider" />${
        subtitle
          ? `\n      <p class="subtitle">${escapeHtml(subtitle)}</p>`
          : ""
      }`;

function legalPage(id) {
  const document = LEGAL_DOCUMENTS[id];
  const sections = document.sections
    .map(
      (section) => `      <section>
        <h2>${escapeHtml(section.title)}</h2>
${section.paragraphs
  .map((paragraph) => `        <p>${formatParagraph(paragraph)}</p>`)
  .join("\n")}
      </section>`,
    )
    .join("\n");

  const fullTitle = `${document.main} ${document.accent}`;
  return layout({
    id,
    title: `${fullTitle} · Closed`,
    description: `${fullTitle} de Closed, la app para grupos privados de amigos.`,
    root: "../",
    body: `${pageTitle(
      document.main,
      document.accent,
      `Actualizado el ${LEGAL_UPDATED_AT}`,
    )}
${sections}`,
  });
}

const FAQ = [
  {
    question: "¿Cómo elimino mi cuenta?",
    answer:
      "En la app, abre el menú de Tus grupos y toca Eliminar cuenta. Se borran tu perfil y el contenido que hayas creado o subido. Los grupos de los que eras propietario pasan a otro miembro, o se borran si no queda nadie. Si ya no tienes la app, pídelo escribiendo al correo de soporte desde la dirección de tu cuenta.",
  },
  {
    question: "¿Cómo reporto un contenido o bloqueo a alguien?",
    answer:
      "Desde las opciones de cualquier mensaje o foto puedes reportarlo o bloquear a quien lo publicó. Revisamos los reportes en un plazo máximo de 24 horas.",
  },
  {
    question: "¿Cómo entro en un grupo?",
    answer:
      "Los grupos son privados: necesitas el código o el enlace de invitación que te pase alguien del grupo.",
  },
  {
    question: "¿Qué hacéis con mis datos?",
    answer:
      "Solo los usamos para que la app funcione: no hay publicidad, no hacemos seguimiento entre apps y no vendemos tus datos. Lo tienes todo en la política de privacidad.",
  },
];

function supportPage() {
  const faq = FAQ.map(
    (item) => `        <div class="faq-item">
          <h3>${escapeHtml(item.question)}</h3>
          <p>${formatParagraph(item.answer)}</p>
        </div>`,
  ).join("\n");

  return layout({
    id: "soporte",
    title: "Soporte · Closed",
    description:
      "Ayuda y contacto de Closed, la app para grupos privados de amigos.",
    root: "",
    body: `${pageTitle("Ayuda y", "soporte")}
      <p class="lead">Closed es una app para grupos privados de amigos: cada grupo es un espacio cerrado donde chatear y organizar planes, gastos, fotos y más.</p>
      <section class="card">
        <h2>Escríbenos</h2>
        <p>Para cualquier duda o problema, o para avisar de un contenido, escribe a:</p>
        <a class="cta" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>
      </section>
      <section>
        <h2>Preguntas frecuentes</h2>
${faq}
      </section>
      <section class="card">
        <h2>Textos legales</h2>
        <ul class="links">
          <li><a href="terminos/">Términos de uso</a></li>
          <li><a href="privacidad/">Política de privacidad</a></li>
        </ul>
      </section>`,
  });
}

function write(relativePath, html) {
  const file = join(DOCS_DIR, relativePath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  console.log(`docs/${relativePath.replaceAll("\\", "/")}`);
}

write("index.html", supportPage());
write(join("terminos", "index.html"), legalPage("terminos"));
write(join("privacidad", "index.html"), legalPage("privacidad"));
