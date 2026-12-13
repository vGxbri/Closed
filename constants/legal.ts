/**
 * Textos legales
 * Términos de uso y política de privacidad de Closed, y datos de contacto de soporte.
 * BORRADOR: revisar antes de publicar y completar los datos entre corchetes.
 * Hay versión en español y en inglés; la española es la que vale legalmente y la
 * inglesa lo dice al principio. Si se cambia una, cambiar también la otra.
 * La web pública (docs/) se genera desde aquí: tras cambiarlos, ejecutar
 * `node scripts/build-legal-site.mjs`.
 */

/** Correo al que llegan las consultas de soporte y los avisos de contenido. */
export const SUPPORT_EMAIL = "soporte.closed@gmail.com";

/** Persona responsable de la app y del tratamiento de datos. */
export const LEGAL_OWNER = "Gabriel Francisque Almarcha Martínez";

export type LegalLanguage = "es" | "en";

export const LEGAL_UPDATED_AT: Record<LegalLanguage, string> = {
  es: "7 de diciembre de 2026",
  en: "December 7, 2026",
};

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export interface LegalDocument {
  main: string;
  accent: string;
  sections: LegalSection[];
}

export type LegalDocumentId = "terminos" | "privacidad";

const TERMS: LegalDocument = {
  main: "Términos",
  accent: "de uso",
  sections: [
    {
      title: "Qué es Closed",
      paragraphs: [
        `Closed es una app para grupos privados de amigos, ofrecida por ${LEGAL_OWNER}. Al crear una cuenta o seguir usando la app aceptas estos términos. Si no estás de acuerdo, no uses Closed.`,
        "Necesitas tener al menos 16 años para usar la app.",
      ],
    },
    {
      title: "Tu cuenta",
      paragraphs: [
        "Eres responsable de lo que se haga con tu cuenta y de mantener segura tu contraseña. Puedes eliminar tu cuenta cuando quieras desde el menú de Tus grupos.",
      ],
    },
    {
      title: "Lo que publicas",
      paragraphs: [
        "Tú eres el dueño de los mensajes, fotos, vídeos y demás contenido que compartes. Nos das permiso para guardarlo y mostrarlo a los miembros de los grupos donde lo publicas, solo para que la app funcione.",
        "Solo debes compartir contenido que tengas derecho a compartir y que no vulnere los derechos de otras personas, como su imagen o su intimidad.",
      ],
    },
    {
      title: "Tolerancia cero con el contenido ofensivo",
      paragraphs: [
        "En Closed no se permite el contenido ni el comportamiento abusivo. Está prohibido publicar contenido sexual explícito, violento, que incite al odio o a la discriminación, que acose, amenace o intimide a otras personas, que sea ilegal o que muestre a alguien sin su consentimiento. Tampoco se permite el spam ni suplantar a otras personas.",
        "Puedes reportar cualquier mensaje, foto o usuario y bloquear a quien quieras. Revisamos los reportes en un plazo máximo de 24 horas. Si un contenido incumple estas normas lo eliminamos, y podemos suspender o eliminar la cuenta de quien lo publicó.",
      ],
    },
    {
      title: "Grupos",
      paragraphs: [
        "Los propietarios y administradores de cada grupo pueden gestionar sus miembros, sus permisos y su contenido. Closed no se hace responsable de cómo se organiza cada grupo, pero actuará ante cualquier contenido que incumpla estos términos.",
      ],
    },
    {
      title: "El servicio",
      paragraphs: [
        "Closed se ofrece tal cual, sin garantías de que funcione siempre sin interrupciones ni errores. Podemos cambiar o dejar de ofrecer funciones, y modificar estos términos; si el cambio es importante, te avisaremos en la app.",
        "En la medida en que lo permita la ley, no respondemos de los daños indirectos derivados del uso de la app ni del contenido que publiquen otros usuarios.",
      ],
    },
    {
      title: "Ley aplicable y contacto",
      paragraphs: [
        "Estos términos se rigen por la ley española, sin perjuicio de los derechos que te reconozca la ley de tu país de residencia.",
        `Para cualquier duda o para avisar de un contenido, escribe a ${SUPPORT_EMAIL}.`,
      ],
    },
  ],
};

const PRIVACY: LegalDocument = {
  main: "Política",
  accent: "de privacidad",
  sections: [
    {
      title: "Responsable",
      paragraphs: [
        `El responsable del tratamiento de tus datos es ${LEGAL_OWNER}. Puedes contactar en ${SUPPORT_EMAIL}.`,
      ],
    },
    {
      title: "Qué datos tratamos",
      paragraphs: [
        "Datos de cuenta: tu correo, tu nombre y tu foto de perfil. Si entras con Google, recibimos de Google tu nombre, tu correo y tu foto. Si entras con Apple, recibimos de Apple tu nombre y tu correo, que puede ser una dirección privada de reenvío si así lo eliges.",
        "Contenido que compartes en tus grupos: mensajes, fotos y vídeos, eventos, gastos, notas, listas, votaciones y el nombre y la foto que uses en cada grupo.",
        "Reportes y bloqueos que hagas, para poder revisarlos y aplicarlos.",
        "No usamos publicidad, no hacemos seguimiento entre apps y no vendemos tus datos.",
      ],
    },
    {
      title: "Para qué y con qué base",
      paragraphs: [
        "Usamos tus datos para darte el servicio: crear tu cuenta, mostrar tu contenido a los miembros de tus grupos y mantener la app segura, lo que incluye revisar los reportes. La base legal es el contrato que aceptas con los términos de uso y nuestro interés legítimo en evitar abusos.",
      ],
    },
    {
      title: "Quién puede verlos",
      paragraphs: [
        "Lo que publicas en un grupo solo lo ven los miembros de ese grupo. Tu nombre y tu foto de perfil pueden verlos los usuarios que compartan grupo contigo.",
        "Los datos se guardan en Supabase, nuestro proveedor de base de datos y almacenamiento, en servidores de la Unión Europea (Irlanda). El inicio de sesión con Google o con Apple lo gestionan Google y Apple.",
      ],
    },
    {
      title: "Cuánto tiempo los guardamos",
      paragraphs: [
        "Mientras tengas la cuenta. Si eliminas tu cuenta desde la app, borramos tu perfil y el contenido que hayas creado o subido. Los grupos de los que eras propietario pasan a otro miembro, o se borran si no queda nadie.",
        "Los reportes pueden conservarse un tiempo limitado después para atender posibles reclamaciones.",
      ],
    },
    {
      title: "Tus derechos",
      paragraphs: [
        `Puedes acceder a tus datos, corregirlos, borrarlos, oponerte a su uso, limitarlo o pedir una copia escribiendo a ${SUPPORT_EMAIL}. Si crees que no los tratamos bien, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).`,
      ],
    },
    {
      title: "Menores",
      paragraphs: [
        "Closed no está dirigida a menores de 16 años. Si sabemos que una cuenta pertenece a un menor de esa edad, la eliminaremos.",
      ],
    },
  ],
};

/** Aviso al principio de la versión inglesa: manda la española. */
const TRANSLATION_NOTICE: LegalSection = {
  title: "About this translation",
  paragraphs: [
    "This English version is provided for convenience. The Spanish version is the legally binding one: if the two differ, the Spanish version prevails.",
  ],
};

const TERMS_EN: LegalDocument = {
  main: "Terms",
  accent: "of use",
  sections: [
    TRANSLATION_NOTICE,
    {
      title: "What Closed is",
      paragraphs: [
        `Closed is an app for private groups of friends, provided by ${LEGAL_OWNER}. By creating an account or continuing to use the app you accept these terms. If you don't agree, don't use Closed.`,
        "You must be at least 16 years old to use the app.",
      ],
    },
    {
      title: "Your account",
      paragraphs: [
        "You're responsible for what's done with your account and for keeping your password safe. You can delete your account whenever you want from the Your groups menu.",
      ],
    },
    {
      title: "What you post",
      paragraphs: [
        "You own the messages, photos, videos and other content you share. You give us permission to store it and show it to the members of the groups where you post it, only so the app can work.",
        "Only share content you have the right to share and that doesn't infringe other people's rights, such as their image or their privacy.",
      ],
    },
    {
      title: "Zero tolerance for objectionable content",
      paragraphs: [
        "Abusive content and behavior are not allowed on Closed. It's forbidden to post content that is sexually explicit, violent, that incites hatred or discrimination, that harasses, threatens or intimidates other people, that is illegal or that shows someone without their consent. Spam and impersonating other people are not allowed either.",
        "You can report any message, photo or user and block anyone you want. We review reports within 24 hours at most. If content breaks these rules we remove it, and we may suspend or delete the account of whoever posted it.",
      ],
    },
    {
      title: "Groups",
      paragraphs: [
        "The owners and admins of each group can manage its members, its permissions and its content. Closed is not responsible for how each group is run, but will act on any content that breaks these terms.",
      ],
    },
    {
      title: "The service",
      paragraphs: [
        "Closed is provided as is, with no guarantee that it will always work without interruptions or errors. We may change or stop offering features, and change these terms; if the change is important, we'll let you know in the app.",
        "To the extent permitted by law, we are not liable for indirect damages arising from the use of the app or from content posted by other users.",
      ],
    },
    {
      title: "Governing law and contact",
      paragraphs: [
        "These terms are governed by Spanish law, without prejudice to the rights granted to you by the law of your country of residence.",
        `For any questions or to report content, write to ${SUPPORT_EMAIL}.`,
      ],
    },
  ],
};

const PRIVACY_EN: LegalDocument = {
  main: "Privacy",
  accent: "policy",
  sections: [
    TRANSLATION_NOTICE,
    {
      title: "Controller",
      paragraphs: [
        `The controller of your data is ${LEGAL_OWNER}. You can get in touch at ${SUPPORT_EMAIL}.`,
      ],
    },
    {
      title: "What data we process",
      paragraphs: [
        "Account data: your email, your name and your profile photo. If you sign in with Google, we receive your name, email and photo from Google. If you sign in with Apple, we receive your name and email from Apple, which may be a private relay address if you choose so.",
        "Content you share in your groups: messages, photos and videos, events, expenses, notes, lists, votes and the name and photo you use in each group.",
        "Reports and blocks you make, so we can review and apply them.",
        "We don't use advertising, we don't track you across apps and we don't sell your data.",
      ],
    },
    {
      title: "Why and on what basis",
      paragraphs: [
        "We use your data to provide the service: creating your account, showing your content to the members of your groups and keeping the app safe, which includes reviewing reports. The legal basis is the contract you accept with the terms of use and our legitimate interest in preventing abuse.",
      ],
    },
    {
      title: "Who can see it",
      paragraphs: [
        "What you post in a group is only seen by the members of that group. Your name and profile photo can be seen by users who share a group with you.",
        "Data is stored with Supabase, our database and storage provider, on servers in the European Union (Ireland). Sign-in with Google or Apple is handled by Google and Apple.",
      ],
    },
    {
      title: "How long we keep it",
      paragraphs: [
        "For as long as you have an account. If you delete your account from the app, we delete your profile and the content you created or uploaded. Groups you owned pass to another member, or are deleted if nobody is left.",
        "Reports may be kept for a limited time afterwards to handle possible claims.",
      ],
    },
    {
      title: "Your rights",
      paragraphs: [
        `You can access, correct or delete your data, object to or restrict its use, or ask for a copy by writing to ${SUPPORT_EMAIL}. If you think we're not handling it properly, you can complain to the Spanish Data Protection Agency (aepd.es).`,
      ],
    },
    {
      title: "Children",
      paragraphs: [
        "Closed is not intended for children under 16. If we learn that an account belongs to someone under that age, we'll delete it.",
      ],
    },
  ],
};

export const LEGAL_DOCUMENTS: Record<
  LegalLanguage,
  Record<LegalDocumentId, LegalDocument>
> = {
  es: { terminos: TERMS, privacidad: PRIVACY },
  en: { terminos: TERMS_EN, privacidad: PRIVACY_EN },
};
