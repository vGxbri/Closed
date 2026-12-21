/**
 * Web pública de Closed
 * Genera en docs/ las páginas de soporte, términos y privacidad que sirve
 * GitHub Pages, a partir de los mismos textos que muestra la app
 * (constants/legal.ts). La versión en español va en la raíz y la inglesa en
 * docs/en/. Ejecutar tras cambiar esos textos:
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

/** Textos fijos de la web en cada idioma. `dir` es la carpeta dentro de docs/. */
const LANGUAGES = {
  es: {
    dir: "",
    pages: {
      soporte: { path: "", label: "Soporte" },
      terminos: { path: "terminos/", label: "Términos" },
      privacidad: { path: "privacidad/", label: "Privacidad" },
      eliminar: {
        path: "eliminar-cuenta/",
        label: "Eliminar cuenta",
        nav: false,
      },
    },
    switchLabel: "English",
    skip: "Saltar al contenido",
    sectionsLabel: "Secciones",
    updatedOn: (date) => `Actualizado el ${date}`,
    legalDescription: (title) =>
      `${title} de Closed, la app para grupos privados de amigos.`,
  },
  en: {
    dir: "en/",
    pages: {
      soporte: { path: "", label: "Support" },
      terminos: { path: "terms/", label: "Terms" },
      privacidad: { path: "privacy/", label: "Privacy" },
      eliminar: {
        path: "delete-account/",
        label: "Delete account",
        nav: false,
      },
    },
    switchLabel: "Español",
    skip: "Skip to content",
    sectionsLabel: "Sections",
    updatedOn: (date) => `Updated ${date}`,
    legalDescription: (title) =>
      `${title} of Closed, the app for private groups of friends.`,
  },
};

/** Enlace relativo; la raíz del sitio desde sí misma es "./". */
const link = (root, path) => `${root}${path}` || "./";

const otherLanguage = (lang) => (lang === "es" ? "en" : "es");

/** Ruta de una página desde la raíz del sitio. */
const sitePath = (lang, id) =>
  `${LANGUAGES[lang].dir}${LANGUAGES[lang].pages[id].path}`;

/** Plantilla común. `root` es la ruta relativa a la raíz del sitio. */
function layout({ lang, id, title, description, root, body }) {
  const strings = LANGUAGES[lang];
  const nav = Object.entries(strings.pages)
    .filter(([, page]) => page.nav !== false)
    .map(
      ([pageId, page]) =>
        `<a href="${link(root, sitePath(lang, pageId))}"${
          pageId === id ? ' aria-current="page"' : ""
        }>${page.label}</a>`,
    )
    .join("\n        ");
  const other = otherLanguage(lang);
  const languageLink = `<a class="lang" href="${link(root, sitePath(other, id))}" hreflang="${other}" lang="${other}">${strings.switchLabel}</a>`;
  const alternates = Object.keys(LANGUAGES)
    .map(
      (code) =>
        `<link rel="alternate" hreflang="${code}" href="${link(root, sitePath(code, id))}" />`,
    )
    .join("\n    ");
  const home = `${root}${strings.dir}` || "./";

  return `<!DOCTYPE html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="color-scheme" content="light dark" />
    <link rel="icon" type="image/png" href="${root}img/favicon.png" />
    <link rel="apple-touch-icon" href="${root}img/icon.png" />
    <link rel="stylesheet" href="${root}styles.css" />
    ${alternates}
  </head>
  <body>
    <a class="skip" href="#contenido">${strings.skip}</a>
    <header class="top">
      <a class="brand" href="${home}">
        <picture>
          <source srcset="${root}img/logo-on-dark.png" media="(prefers-color-scheme: dark)" />
          <img src="${root}img/logo-on-light.png" alt="Closed" width="105" height="24" />
        </picture>
      </a>
      <nav aria-label="${strings.sectionsLabel}">
        ${nav}
      </nav>
      ${languageLink}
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

function legalPage(lang, id) {
  const strings = LANGUAGES[lang];
  const document = LEGAL_DOCUMENTS[lang][id];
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
    lang,
    id,
    title: `${fullTitle} · Closed`,
    description: strings.legalDescription(fullTitle),
    root: lang === "es" ? "../" : "../../",
    body: `${pageTitle(
      document.main,
      document.accent,
      strings.updatedOn(LEGAL_UPDATED_AT[lang]),
    )}
${sections}`,
  });
}

const SUPPORT = {
  es: {
    title: "Soporte · Closed",
    description:
      "Ayuda y contacto de Closed, la app para grupos privados de amigos.",
    main: "Ayuda y",
    accent: "soporte",
    lead: "Closed es una app para grupos privados de amigos: cada grupo es un espacio cerrado donde chatear y organizar planes, gastos, fotos y más.",
    writeTitle: "Escríbenos",
    writeText:
      "Para cualquier duda o problema, o para avisar de un contenido, escribe a:",
    faqTitle: "Preguntas frecuentes",
    legalTitle: "Textos legales",
    termsLink: "Términos de uso",
    privacyLink: "Política de privacidad",
    deleteLink: "Eliminar tu cuenta",
    faq: [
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
    ],
  },
  en: {
    title: "Support · Closed",
    description:
      "Help and contact for Closed, the app for private groups of friends.",
    main: "Help and",
    accent: "support",
    lead: "Closed is an app for private groups of friends: each group is a closed space to chat and organize plans, expenses, photos and more.",
    writeTitle: "Write to us",
    writeText: "For any question or problem, or to report content, write to:",
    faqTitle: "Frequently asked questions",
    legalTitle: "Legal",
    termsLink: "Terms of use",
    privacyLink: "Privacy policy",
    deleteLink: "Delete your account",
    faq: [
      {
        question: "How do I delete my account?",
        answer:
          "In the app, open the Your groups menu and tap Delete account. Your profile and the content you created or uploaded are deleted. Groups you owned pass to another member, or are deleted if nobody is left. If you no longer have the app, ask for it by writing to the support email from your account's address.",
      },
      {
        question: "How do I report content or block someone?",
        answer:
          "From the options of any message or photo you can report it or block whoever posted it. We review reports within 24 hours at most.",
      },
      {
        question: "How do I join a group?",
        answer:
          "Groups are private: you need the invite code or link that someone in the group gives you.",
      },
      {
        question: "What do you do with my data?",
        answer:
          "We only use it so the app works: there's no advertising, we don't track you across apps and we don't sell your data. You'll find everything in the privacy policy.",
      },
    ],
  },
};

function supportPage(lang) {
  const text = SUPPORT[lang];
  const pages = LANGUAGES[lang].pages;
  const faq = text.faq
    .map(
      (item) => `        <div class="faq-item">
          <h3>${escapeHtml(item.question)}</h3>
          <p>${formatParagraph(item.answer)}</p>
        </div>`,
    )
    .join("\n");

  return layout({
    lang,
    id: "soporte",
    title: text.title,
    description: text.description,
    root: lang === "es" ? "" : "../",
    body: `${pageTitle(text.main, text.accent)}
      <p class="lead">${escapeHtml(text.lead)}</p>
      <section class="card">
        <h2>${escapeHtml(text.writeTitle)}</h2>
        <p>${escapeHtml(text.writeText)}</p>
        <a class="cta" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>
      </section>
      <section>
        <h2>${escapeHtml(text.faqTitle)}</h2>
${faq}
      </section>
      <section class="card">
        <h2>${escapeHtml(text.legalTitle)}</h2>
        <ul class="links">
          <li><a href="${pages.terminos.path}">${escapeHtml(text.termsLink)}</a></li>
          <li><a href="${pages.privacidad.path}">${escapeHtml(text.privacyLink)}</a></li>
          <li><a href="${pages.eliminar.path}">${escapeHtml(text.deleteLink)}</a></li>
        </ul>
      </section>`,
  });
}

/**
 * Eliminar la cuenta. Google Play pide una página web donde pedir el borrado
 * sin tener la app instalada.
 */
const DELETE_ACCOUNT = {
  es: {
    title: "Eliminar tu cuenta · Closed",
    description: "Cómo eliminar tu cuenta de Closed y qué datos se borran.",
    main: "Eliminar",
    accent: "tu cuenta",
    lead: "Puedes eliminar tu cuenta de Closed cuando quieras, desde la app o escribiéndonos.",
    sections: [
      {
        title: "Desde la app",
        steps: [
          "Abre Closed e inicia sesión.",
          "En Tus grupos, abre el menú.",
          "Toca Eliminar cuenta y confírmalo.",
        ],
      },
      {
        title: "Sin la app",
        paragraphs: [
          `Escribe a ${SUPPORT_EMAIL} desde el correo de tu cuenta, con el asunto «Eliminar cuenta». Si entraste con Google o con Apple, usa el correo de esa cuenta. La eliminaremos en un plazo máximo de 30 días y te avisaremos al terminar.`,
        ],
      },
      {
        title: "Qué se borra",
        paragraphs: [
          "Tu perfil (correo, nombre y foto) y el contenido que hayas creado o subido: mensajes, fotos y vídeos, eventos, gastos, notas y demás.",
          "Los grupos de los que eras propietario pasan a otro miembro, o se borran si no queda nadie.",
          "Los reportes de contenido pueden conservarse un tiempo limitado para atender posibles reclamaciones. Lo tienes en la política de privacidad.",
        ],
      },
    ],
  },
  en: {
    title: "Delete your account · Closed",
    description: "How to delete your Closed account and which data is deleted.",
    main: "Delete",
    accent: "your account",
    lead: "You can delete your Closed account whenever you want, from the app or by writing to us.",
    sections: [
      {
        title: "From the app",
        steps: [
          "Open Closed and sign in.",
          "In Your groups, open the menu.",
          "Tap Delete account and confirm.",
        ],
      },
      {
        title: "Without the app",
        paragraphs: [
          `Write to ${SUPPORT_EMAIL} from your account's email address, with the subject "Delete account". If you signed in with Google or Apple, use that account's email. We'll delete it within 30 days at most and let you know when it's done.`,
        ],
      },
      {
        title: "What is deleted",
        paragraphs: [
          "Your profile (email, name and photo) and the content you created or uploaded: messages, photos and videos, events, expenses, notes and more.",
          "Groups you owned pass to another member, or are deleted if nobody is left.",
          "Content reports may be kept for a limited time to handle possible claims. You'll find this in the privacy policy.",
        ],
      },
    ],
  },
};

function deleteAccountPage(lang) {
  const text = DELETE_ACCOUNT[lang];
  const sections = text.sections
    .map((section) => {
      const content = section.steps
        ? `        <ol>
${section.steps.map((step) => `          <li>${escapeHtml(step)}</li>`).join("\n")}
        </ol>`
        : section.paragraphs
            .map((paragraph) => `        <p>${formatParagraph(paragraph)}</p>`)
            .join("\n");
      return `      <section>
        <h2>${escapeHtml(section.title)}</h2>
${content}
      </section>`;
    })
    .join("\n");

  return layout({
    lang,
    id: "eliminar",
    title: text.title,
    description: text.description,
    root: lang === "es" ? "../" : "../../",
    body: `${pageTitle(text.main, text.accent)}
      <p class="lead">${escapeHtml(text.lead)}</p>
${sections}`,
  });
}

function write(relativePath, html) {
  const file = join(DOCS_DIR, relativePath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  console.log(`docs/${relativePath.replaceAll("\\", "/")}`);
}

for (const lang of Object.keys(LANGUAGES)) {
  for (const id of ["soporte", "terminos", "privacidad", "eliminar"]) {
    const html =
      id === "soporte"
        ? supportPage(lang)
        : id === "eliminar"
          ? deleteAccountPage(lang)
          : legalPage(lang, id);
    write(join(sitePath(lang, id), "index.html"), html);
  }
}
